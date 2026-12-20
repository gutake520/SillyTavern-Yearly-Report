import test from 'node:test';
import assert from 'node:assert/strict';
import { latest, scan, collectSource, report, finish } from './stats.js';
test('December opening date in local time', () => {
    assert.equal(latest(new Date(2026, 11, 14, 23, 59)), 2025);
    assert.equal(latest(new Date(2026, 11, 15)), 2026);
    assert.equal(latest(new Date(2027, 0, 1)), 2026);
});
const msg = (date, mes = '想你') => ({ is_user: true, mes, send_date: date });
test('year, branches, duplicate names, group separation and midnight', () => {
    const r = report(2026, new Date(2027, 0, 3));
    const s = collectSource(r, { name: '同名', avatar: '1.png' }, Date.parse);
    const a = msg('2026-01-01T00:00:00', '想你想你');
    s.add([
        {},
        msg('2025-12-31T23:59:59'),
        a,
        msg('2026-01-02T05:59:00'),
        { ...a, is_system: true },
        msg('bad'),
    ]);
    s.add([
        a,
        { ...msg('2026-12-31T23:59:59'), is_user: false, swipes: ['1', '2', '3'] },
        msg('2027-01-01T00:00:00'),
    ]);
    s.add([msg('2026-01-04T15:00:00')]);
    s.close();
    const t = collectSource(r, { name: '同名', avatar: '2.png' }, Date.parse);
    t.add([a]);
    t.close();
    const g = collectSource(r, { group: true, name: '群' }, Date.parse);
    g.add([a]);
    g.close();
    finish(r);
    assert.deepEqual([r.sent, r.received, r.people.length, r.groups, r.chats, r.started], [5, 1, 2, 1, 5, 4]);
    assert.deepEqual(
        [r.streak, r.reunion.gap, r.rerolls, r.max, r.night, r.words[2], r.invalid],
        [2, 2, 2, 2, 4, 8, 1],
    );
    assert.equal(new Date(r.late.time).getHours(), 5);
});
test('future messages and untouched greetings excluded', () => {
    const r = report(2026, new Date(2026, 11, 20));
    const s = collectSource(r, { name: '小雪' }, Date.parse);
    s.add([msg('2026-12-21T01:00:00')]);
    s.add([{ ...msg('2026-01-01T01:00:00'), is_user: false }]);
    s.close();
    assert.equal(r.chats, 0);
});
test('abort before making requests', async () => {
    const ctl = new AbortController();
    ctl.abort();
    await assert.rejects(
        scan({ characters: [{ avatar: 'a.png' }] }, 2026, ctl.signal, () => {}),
        { name: 'AbortError' },
    );
});
