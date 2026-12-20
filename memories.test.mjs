import test from 'node:test';
import assert from 'node:assert/strict';
import { batches, requests, compose, profile, samples, fullText } from './memories.js';
import { readMemories } from './stats.js';
const person = { avatar: 'top.png', name: '雪', days: new Set([1, 15]), chats: 1, count: 2 };
const report = { people: [person], year: 2026, until: +new Date(2026, 11, 20) };
const options = {
    data: '资料',
    extra: '小猫',
    rules: '写信',
    signal: new AbortController().signal,
    progress: () => {},
};
test('only the top single chat within this year, current swipes, no duplicated branches', async (t) => {
    const rows = [
        { mes: '春天', is_user: true, send_date: '2026-04-01' },
        { mes: '信', swipes: ['信', '秘密'], send_date: '2026-04-02' },
        { mes: '往年', send_date: '2025-12-01' },
        { mes: '系统', is_system: true, send_date: '2026-04-03' },
        { mes: '未来', send_date: '2026-12-28' },
    ];
    t.mock.method(globalThis, 'fetch', async (url, { body }) => {
        assert.equal(JSON.parse(body).avatar_url, 'top.png');
        assert.ok(!url.includes('group'));
        return Response.json(url.includes('characters') ? [{ file_id: 'a' }, { file_id: 'b' }] : rows);
    });
    const data = await readMemories(
        { getRequestHeaders: () => ({}), timestampToMoment: Date.parse },
        report,
        options.signal,
    );
    assert.equal(data.partial, false);
    assert.deepEqual(
        data.messages.map((m) => m.text),
        ['春天', '信'],
    );
});
test('persona, character, scenario, example and actor names', () => {
    const data = profile({ name1: '一', powerUserSettings: { persona_description: '画家' } }, report, {
        data: {
            description: '描述',
            scenario: '学校',
            mes_example: '{{char}}和{{user}}',
            personality: '安静',
        },
    });
    for (const word of ['雪和一', '画家', '描述', '学校', '安静', '14 天']) assert.ok(data.includes(word));
});
test('sample windows and edited single request', async () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
        time: i,
        text: '第' + i + '句',
        thread: 1,
        user: i % 2,
    }));
    assert.equal(samples(rows).split('\n').length, 12);
    assert.equal(fullText(rows).split('\n').length, 30);
    let count = 0;
    await compose({
        ...options,
        memory: '保留',
        generate: async ({ prompt, systemPrompt }) => {
            count++;
            assert.equal(systemPrompt, '写信');
            assert.ok(prompt.includes('保留') && prompt.includes('小猫'));
            return '好';
        },
    });
    assert.equal(count, 1);
});
test('deep split, hierarchical summaries, exact request count and no raw text in final', async () => {
    const memory = '原文🌸'.repeat(13000);
    const parts = batches(memory);
    assert.equal(parts.join(''), memory);
    let calls = 0;
    const out = await compose({
        ...options,
        deep: true,
        memory,
        generate: async ({ prompt, systemPrompt }) => {
            calls++;
            if (systemPrompt === '写信') {
                assert.ok(prompt.includes('摘要') && !prompt.includes('原文'));
                return '信';
            }
            assert.ok(!prompt.includes('小猫'));
            return '摘要';
        },
    });
    assert.equal(out, '信');
    assert.equal(calls, requests(parts.length));
    assert.equal(calls, 12);
});
test('cancellation blocks subsequent requests', async () => {
    const ctl = new AbortController();
    let count = 0;
    await assert.rejects(
        compose({
            ...options,
            deep: true,
            memory: '信'.repeat(9000),
            signal: ctl.signal,
            generate: async () => {
                count++;
                ctl.abort();
                return '摘要';
            },
        }),
        { name: 'AbortError' },
    );
    assert.equal(count, 1);
});
