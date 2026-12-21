// Keep only counts and short labels in the finished report.
const text = value => typeof value === 'string' ? value.trim() : '';
const size = value => Array.from(value.replace(/\s/gu, '')).length;
const entries = book => Object.values(book?.entries ?? {}).map(e => text(e?.content)).filter(Boolean);
const increment = (map, key) => map.set(key, (map.get(key) || 0) + 1);
const common = new Set('一个 这个 那个 自己 他们 我们 你们 可以 没有 什么 不是 时候 这样 需要 但是 已经 进行 不会 如果 必须 以及 不能 所有'.split(' '));

export function summarize(cards, standalone, presets) {
    const books = new Map(), words = new Map(), marks = new Map();
    let segmenter;
    try {
        segmenter = new Intl.Segmenter('zh', { granularity: 'word' });
    } catch { /* Some WebViews have no word segmenter. */ }
    const pairs = new Map(), singles = new Map();
    const particle = /[的了是在有和与着个也就都而又我你他她它们这那过很地得不]/u;
    function recordHan(chunk) {
        if (segmenter && chunk.length >= 2) {
            let found = false;
            try {
                for (const { segment } of segmenter.segment(chunk)) {
                    if (/^\p{Script=Han}{2,12}$/u.test(segment) && !common.has(segment)) {
                        increment(words, segment);
                        found = true;
                    }
                }
                if (found) return;
            } catch { segmenter = null; }
        }
        // Never join across punctuation, markup or non-Han text.
        let previous = '';
        for (const char of chunk) {
            increment(singles, char);
            const pair = previous + char;
            if (previous && !particle.test(pair) && !common.has(pair)) increment(pairs, pair);
            previous = char;
        }
    }
    function count(lines) {
        let total = 0;
        for (const line of lines) {
            total += size(line);
            const plain = line.replace(/\{\{[^{}]*\}\}|<[^<>]*>/g, ' ');
            if (!/\p{Script=Han}/u.test(plain)) continue;
            for (const m of plain.matchAll(/[，。！？、；：“”‘’「」『』（）《》〈〉【】〔〕…—]/gu)) increment(marks, m[0]);
            for (const [chunk] of plain.matchAll(/\p{Script=Han}{1,1024}/gu)) recordHan(chunk);
        }
        return total;
    }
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
    const top = (map, n) => [...map].sort((a, b) => b[1] - a[1]).slice(0, n);
    const ranked = words.size ? words : pairs.size ? pairs : singles;
    const wordLabel = words.size ? '常写的词' : pairs.size ? '常写的两字组合' : '常写的字';
    return { roles, independent, presets: presets.length, parts, total, titles, books: books.size,
        nEntries, nPrompts: prompts.length, greetings: sum(roles, 'n'), longest: best('profile'),
        most: best('n'), wordLabel, words: top(ranked, 3), marks: top(marks, 3) };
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
        roles.push({ name, data, linked });
        tick();
    }
    for (const { name } of books) {
        signal.throwIfAborted();
        try { independent.push(await load(name)); }
        catch { warnings.push('世界书未读取：' + name); }
        tick();
    }
    for (const { preset, name } of presets) {
        if (preset && typeof preset === 'object') saved.push(preset);
        else warnings.push('预设未读取：' + name);
        tick();
    }
    const report = roles.length + independent.length + saved.length ? summarize(roles, independent, saved) : null;
    return { report, warnings };
}
