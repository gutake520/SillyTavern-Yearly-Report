// Keep only counts and short labels in the finished report.
const text = value => typeof value === 'string' ? value.trim() : '';
const size = value => Array.from(value.replace(/\s/gu, '')).length;
const entries = book => Object.values(book?.entries ?? {}).map(e => text(e?.content)).filter(Boolean);
const count = lines => lines.reduce((sum, line) => sum + size(line), 0);

export function workDay(value, parseLegacy) {
    if (!value) return '';
    const raw = String(value).trim();
    const iso = /^(\d{4}-\d{2}-\d{2})(?:$|T| )/.exec(raw);
    if (iso) {
        const check = new Date(iso[1] + 'T00:00:00Z');
        if (!Number.isFinite(+check) || check.toISOString().slice(0, 10) !== iso[1]) return '';
        if (raw.length === 10) return raw;
    }
    let d;
    if (/^\d{10}(?:\d{3})?$/.test(raw)) d = new Date(Number(raw) * (raw.length === 10 ? 1000 : 1));
    else if (iso) d = new Date(raw);
    else {
        try { d = new Date(+parseLegacy(raw)); } catch { return ''; }
    }
    if (!Number.isFinite(+d) || +d <= 0) return '';
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

export function firstWork(works, saved) {
    const manual = saved?.key && works.find(w => w.key === saved.key);
    if (manual) return { ...manual, day: workDay(saved.day), confirmed: true };
    const dated = works.filter(w => w.day).sort((a,b) => a.day.localeCompare(b.day));
    return dated[0] ?? (works.length === 1 ? works[0] : null);
}

export function summarize(cards, standalone, presets) {
    const books = new Map();
    function addBook(book) {
        const lines = entries(book);
        const key = lines.length ? JSON.stringify(lines.sort()) : book;
        if (!books.has(key)) books.set(key, { length: count(lines), n: lines.length });
        return books.get(key);
    }
    const roles = cards.map(({ name, data, linked }) => {
        const profile = count(['description', 'personality', 'scenario', 'mes_example',
            'system_prompt', 'post_history_instructions'].map(k => text(data[k])).concat(text(data.extensions?.depth_prompt?.prompt)));
        const greetings = [data.first_mes, ...(Array.isArray(data.alternate_greetings) ? data.alternate_greetings : [])]
            .map(text).filter(Boolean);
        const opening = count(greetings);
        const lore = [...new Set(linked.map(addBook))].reduce((sum, b) => sum + b.length, 0);
        return { name, profile, opening, n: greetings.length, total: profile + opening + lore };
    }).sort((a, b) => b.total - a.total);
    const before = books.size;
    standalone.forEach(addBook);
    const independent = books.size - before;
    const prompts = presets.flatMap(p => Object.values(p.prompts ?? {}).map(x => text(x?.content)).filter(Boolean));
    const sum = (list, key) => list.reduce((s, item) => s + item[key], 0);
    const parts = [sum(roles, 'profile'), sum(roles, 'opening'), sum([...books.values()], 'length'), count(prompts)];
    const total = parts.reduce((a, b) => a + b, 0);
    const nEntries = sum([...books.values()], 'n');
    const best = key => roles.reduce((a, b) => !a || b[key] > a[key] ? b : a, null);
    const titles = [
        roles.length >= 15 ? '造物主' : roles.length >= 5 ? '群像执笔人' : roles.length && '初执笔墨',
        roles[0]?.total > 20000 && '鸿篇巨制',
        nEntries > 100 && '世界构筑师',
        best('n')?.n >= 5 && '命运编织者',
        total > 100000 && '十万字作家',
        presets.length >= 3 && '幕后执笔人',
    ].filter(Boolean);
    if (!titles.length) titles.push(independent ? '世界绘梦人' : '提词人');
    return { roles, independent, presets: presets.length, parts, total, titles, books: books.size,
        nEntries, nPrompts: prompts.length, greetings: sum(roles, 'n'), longest: best('profile'),
        most: best('n') };
}

export async function catalog(ctx) {
    let wi;
    try {
        wi = await import('/scripts/world-info.js');
    } catch { /* Some hosts expose world info only through the context. */ }
    const names = ctx.getWorldInfoNames?.() ?? wi?.world_names;
    const extras = wi?.world_info?.charLore ?? ctx.worldInfo?.charLore ?? [];
    const cards = ctx.characters.filter(c => c?.avatar).map(c => ({
        id: c.avatar, name: c.name, card: c,
        extra: extras.find(x => x.name === c.avatar.replace(/\.[^.]+$/, ''))?.extraBooks ?? [],
    }));
    const books = [...new Set(names ?? [])].map(name => ({ id: name, name }));
    let list;
    try { list = ctx.getPresetManager?.('openai')?.getPresetList?.('openai'); }
    catch { /* Other work types remain available without a preset manager. */ }
    const presets = Object.entries(list?.preset_names ?? {}).map(([key, value]) => {
        const [name, index] = Array.isArray(list.preset_names) ? [value, key] : [key, value];
        return { id: name, name, preset: list.presets[index] };
    });
    return [cards, names ? books : null, list ? presets : null];
}

export async function readWorks(ctx, [cards, books, presets], signal, progress) {
    const cache = new Map(), warnings = [], roles = [], independent = [], saved = [];
    const works = [];
    function record(type, id, name, item) {
        const date = item.create_date ?? item.created_at ?? item.createdAt ?? item.creation_date;
        works.push({ type, id, key: JSON.stringify([type, id]), name, day: workDay(date, ctx.timestampToMoment) });
    }
    const knownBooks = ctx.getWorldInfoNames?.();
    async function load(name) {
        if (!cache.has(name)) cache.set(name, Promise.resolve().then(() => ctx.loadWorldInfo(name)).then(book => {
            // The server may return an empty placeholder for a missing file.
            if (!book?.entries || (knownBooks && !knownBooks.includes(name) && !Object.keys(book.entries).length)) throw Error();
            return book;
        }));
        return cache.get(name);
    }
    let done = 0;
    const tick = () => { signal.throwIfAborted(); progress(++done, cards.length + books.length + presets.length); };
    for (const { card, id, name, extra } of cards) {
        signal.throwIfAborted();
        let full = card;
        if (card.shallow) {
            try {
                const res = await fetch('/api/characters/get', { method: 'POST', signal,
                    headers: ctx.getRequestHeaders(), body: JSON.stringify({ avatar_url: id }) });
                if (!res.ok) throw Error();
                full = await res.json();
                if (!full?.name || full.shallow) throw Error();
            } catch {
                tick();
                warnings.push('角色卡未读取：' + name);
                continue;
            }
        }
        const data = { ...full, ...full.data };
        const primary = data.extensions?.world;
        const linked = [];
        let embedded = data.character_book;
        for (const book of new Set([primary, ...extra].filter(Boolean))) {
            signal.throwIfAborted();
            try {
                linked.push(await load(book));
                if (book === primary) embedded = null;
            } catch {
                warnings.push(book === primary && embedded?.entries ? '已用卡内副本：' + book : '世界书未读取：' + book);
            }
        }
        if (embedded?.entries) linked.push(embedded);
        record(0, id, name, data);
        roles.push({ name, data, linked });
        tick();
    }
    for (const { name } of books) {
        signal.throwIfAborted();
        try {
            const book = await load(name);
            independent.push(book);
            record(1, name, name, book);
        }
        catch { warnings.push('世界书未读取：' + name); }
        tick();
    }
    for (const { preset, name } of presets) {
        if (preset && typeof preset === 'object') {
            saved.push(preset);
            record(2, name, name, preset);
        }
        else warnings.push('预设未读取：' + name);
        tick();
    }
    const report = roles.length + independent.length + saved.length ? summarize(roles, independent, saved) : null;
    if (report) report.works = works;
    return { report, warnings };
}
