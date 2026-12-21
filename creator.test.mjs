import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, readWorks, catalog } from './creator.js';

const book = (...lines) => ({ entries: lines.map(content => ({ content })) });
const read = (ctx, chosen) => readWorks(ctx, chosen, new AbortController().signal, () => {});

test('all greetings regardless of year, shared books count once globally and once on each card', async () => {
    const current = book('星辰', '海');
    let calls = 0;
    const ctx = {
        characters: ['a.png', 'b.png'].map(avatar => ({ avatar, name: '同名', create_date: '2025-01-01',
            data: { description: '小 鱼', first_mes: '你', alternate_greetings: ['好', '  '],
                character_book: book('旧版'), extensions: { world: '海洋' } } })),
        getWorldInfoNames: () => ['海洋', '副本', '岛'],
        loadWorldInfo: async name => { calls++; return name === '海洋' ? current : name === '岛' ? book('岛') : book('海','星辰'); },
        getPresetManager: () => ({ getPresetList: () => ({ preset_names: { A: 1 }, presets: [{}, { prompts: [{content:'提示'}, {}] }] }) }),
    };
    const groups = await catalog(ctx);
    const {report: r, warnings} = await read(ctx, groups);
    assert.deepEqual(warnings, []);
    assert.equal(calls, 3);
    assert.equal(r.greetings, 4);
    assert.deepEqual(r.roles.map(x => x.total), [7, 7]);
    assert.equal(r.independent, 1);
    assert.equal(r.books, 2);
    assert.equal(r.nEntries, 3);
    assert.deepEqual(r.parts, [4, 4, 4, 2]);
    assert.equal(r.total, 14);
});

test('missing linked file uses embedded copy and reports warning', async () => {
    const card = { data: { extensions: { world: 'missing' }, character_book: book('星光') } };
    const { report, warnings } = await read({ getWorldInfoNames: () => [], loadWorldInfo: () => ({ entries: {} }) },
        [[{ card, extra: [] }], [], []]);
    assert.equal(report.total, 2);
    assert.equal(warnings.length, 1);
});

test('standalone books and presets work without characters', () => {
    assert.equal(summarize([], [book('你好')], []).independent, 1);
    assert.equal(summarize([], [], [{prompts:[{content:'🤔 a'}, {content:''}]}]).total, 2);
    assert.ok(summarize([], [], [{},{},{}]).titles.includes('幕后执笔人'));
});

test('no cap at 20 and inclusive greeting threshold', () => {
    const cards = Array.from({length:21}, () => ({data:{first_mes:'一',alternate_greetings:['二','三','四','五']},linked:[]}));
    const r = summarize(cards, [], []);
    assert.equal(r.roles.length, 21);
    assert.deepEqual(r.titles, ['造物主', '命运编织者']);
});

test('Chinese word and punctuation ranks ignore foreign text and markup without affecting totals', () => {
    const mixed = 'die der und die der und. {{角色，角色}} <标签>星空，星空。</标签> {test}';
    const r = summarize([], [book(mixed)], []);
    assert.deepEqual(r.words, [['星空', 2]]);
    assert.deepEqual(r.marks, [['，', 1], ['。', 1]]);
    assert.equal(r.total, mixed.replace(/\s/g, '').length);
    const foreign = summarize([], [], [{ prompts: [{ content: 'die der und! {user}' }] }]);
    assert.deepEqual(foreign.words, []);
    assert.deepEqual(foreign.marks, []);
    assert.ok(foreign.total > 0);
});

test('WebViews without usable Chinese segmentation still show Chinese frequencies', () => {
    const original = Intl.Segmenter;
    try {
        for (const impl of [undefined, class { segment(s) { return Array.from(s, segment => ({ segment })); } },
            class { segment() { throw Error(); } }]) {
            Intl.Segmenter = impl;
            const r = summarize([], [book('星空，星空。die der und {{角色}}')], []);
            assert.equal(r.wordLabel, '常写的两字组合');
            assert.deepEqual(r.words, [['星空', 2]]);
            assert.deepEqual(r.marks, [['，', 1], ['。', 1]]);
            const single = summarize([], [book('风，雨！风')], []);
            assert.equal(single.wordLabel, '常写的字');
            assert.deepEqual(single.words, [['风', 2], ['雨', 1]]);
        }
    } finally { Intl.Segmenter = original; }
});
