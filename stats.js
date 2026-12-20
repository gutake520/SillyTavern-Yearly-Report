export function latest(now = new Date()) {
    return now.getFullYear() - Number(now.getMonth() !== 11 || now.getDate() < 15);
}

const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
const hours = () => Array(24).fill(0);
export const phrases = ['喜欢你', '爱你', '想你', '亲亲'];
export function report(year, now = new Date()) {
    return {
        year,
        until: Math.min(+now, +new Date(year + 1, 0, 1) - 1),
        people: [],
        groups: 0,
        sent: 0,
        received: 0,
        chars: 0,
        chats: 0,
        started: 0,
        days: new Set(),
        months: Array(12).fill(0),
        hours: hours(),
        words: phrases.map(() => 0),
        rerolls: 0,
        max: 0,
        skipped: 0,
        invalid: 0,
    };
}

export function collectSource(r, source, timestamp, onMessage) {
    const p = { ...source, count: 0, days: new Set(), chats: 0, started: 0, words: 0 };
    const seen = new Set();
    function add(file, thread) {
        let earliest = Infinity;
        let active = false;
        // Ignore untouched greetings and empty chat headers.
        if (!file.some((m) => m?.is_user && !m.is_system)) return;
        for (const m of file) {
            if (!m || m.is_system || typeof m.mes !== 'string' || !m.mes.trim()) continue;
            const time = timestamp(m.send_date);
            if (!Number.isFinite(time)) {
                r.invalid++;
                continue;
            }
            earliest = Math.min(earliest, time);
            if (time < +new Date(r.year, 0, 1) || time > r.until) continue;
            const d = new Date(time),
                h = d.getHours(),
                k = day(d);
            if (!active) {
                active = true;
                r.chats++;
                p.chats++;
            }
            // Branches often share a verbatim prefix.
            const id = JSON.stringify([time, !!m.is_user, m.name, m.mes]);
            if (seen.has(id)) continue;
            seen.add(id);
            onMessage?.({ time, thread, user: !!m.is_user, text: m.mes });
            p.count++;
            r.chars += Array.from(m.mes.replace(/\s/gu, '')).length;
            const entry = { time, name: source.name, text: m.mes.slice(0, 100), user: m.is_user };
            if (!r.first || time < r.first.time) r.first = entry;
            if (m.is_user) {
                r.sent++;
                if (!r.days.has(k)) r.months[d.getMonth()]++;
                r.days.add(k);
                p.days.add(k);
                r.hours[h]++;
                const clock = ((h + 18) % 24) * 3600 + d.getMinutes() * 60 + d.getSeconds();
                if (!r.late || clock > r.late.clock) r.late = { ...entry, clock };
                phrases.forEach((word, i) => {
                    const n = m.mes.split(word).length - 1;
                    r.words[i] += n;
                    p.words += n;
                });
            } else {
                r.received++;
                const n = Array.isArray(m.swipes) ? Math.max(0, m.swipes.length - 1) : 0;
                r.rerolls += n;
                if (n > r.max) {
                    r.max = n;
                    r.maxName = p.name;
                }
            }
        }
        if (active && earliest >= +new Date(r.year, 0, 1)) {
            r.started++;
            p.started++;
        }
    }
    return {
        add,
        close() {
            if (!p.count) return;
            if (p.group) {
                r.groups++;
                return;
            }
            r.people.push(p);
            const days = [...p.days].sort((a, b) => a - b);
            for (let i = 1; i < days.length; i++) {
                const gap = days[i] - days[i - 1];
                if (gap > 1 && gap > (r.reunion?.gap || 0)) r.reunion = { gap, name: p.name };
            }
        },
    };
}

export function finish(r) {
    r.people.sort((a, b) => b.count - a.count);
    r.longest = [...r.people].sort((a, b) => b.days.size - a.days.size)[0];
    r.love = [...r.people].sort((a, b) => b.words - a.words)[0];
    r.night = r.hours.slice(0, 6).reduce((a, b) => a + b, 0);
    r.peak = r.hours.indexOf(Math.max(...r.hours));
    let last,
        run = 0;
    r.streak = 0;
    for (const d of [...r.days].sort((a, b) => a - b)) {
        run = d === last + 1 ? run + 1 : 1;
        last = d;
        r.streak = Math.max(run, r.streak);
    }
    r.titles = [];
    if (r.people[0]?.count > 0.8 * (r.sent + r.received)) r.titles.push('一往情深');
    if (r.people.length > 100) r.titles.push('博爱众生');
    if (r.night > r.sent / 2) r.titles.push('夜间生物');
    if (r.rerolls > 1000) r.titles.push('命运改写者');
    if (r.longest?.days.size > 100) r.titles.push('长情之人');
    if (!r.titles.length) r.titles.push(r.streak >= 7 ? '朝夕相伴' : '故事收藏家');
    return r;
}

export async function scan(ctx, year, signal, progress) {
    const r = report(year);
    const sources = [
        ...Object.values(ctx.characters)
            .filter((c) => c?.avatar && c.avatar !== 'none')
            .map((c) => ({ name: c.name, avatar: c.avatar })),
        ...(ctx.groups || [])
            .filter(Boolean)
            .map((g) => ({ name: g.name, group: true, ids: g.chats || [g.chat_id] })),
    ];
    let next = 0,
        done = 0;
    async function worker() {
        while (next < sources.length) {
            signal.throwIfAborted();
            const s = sources[next++];
            try {
                await readSource(ctx, r, s, signal);
            } catch {
                signal.throwIfAborted();
                r.skipped++;
            }
            progress(++done, sources.length);
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
    }
    await Promise.all([worker(), worker()]);
    signal.throwIfAborted();
    return finish(r);
}

async function readSource(ctx, r, s, signal, onMessage) {
    let thread = 0;
    const post = async (path, body) => {
        const res = await fetch('/api/' + path, {
            method: 'POST',
            headers: ctx.getRequestHeaders(),
            body: JSON.stringify(body),
            signal,
        });
        if (!res.ok) throw Error('读取失败');
        return res.json();
    };
    const timestamp = (value) => {
        if (!value) return NaN;
        try {
            return +ctx.timestampToMoment(value);
        } catch {
            return NaN;
        }
    };
    const list = s.group ? s.ids : await post('characters/chats', { avatar_url: s.avatar, simple: true });
    const ids = s.group
        ? list
        : Object.values(list).map((f) => f.file_id || f.file_name?.replace(/\.jsonl$/i, ''));
    const source = collectSource(r, s, timestamp, onMessage);
    for (const id of new Set(ids.filter(Boolean))) {
        try {
            const data = s.group
                ? await post('chats/group/get', { id })
                : await post('chats/get', {
                      avatar_url: s.avatar,
                      file_name: id,
                      ch_name: s.name,
                  });
            if (!Array.isArray(data)) throw Error();
            source.add(data, ++thread);
        } catch {
            signal.throwIfAborted();
            r.skipped++;
        }
    }
    source.close();
}

export async function readMemories(ctx, reportData, signal) {
    const person = reportData.people[0];
    const data = report(reportData.year, new Date(reportData.until));
    const messages = [];
    await readSource(ctx, data, { name: person.name, avatar: person.avatar }, signal, (m) =>
        messages.push(m),
    );
    signal.throwIfAborted();
    return {
        messages: messages.sort((a, b) => a.time - b.time),
        partial: !!(data.skipped || data.invalid || messages.length !== person.count),
    };
}
