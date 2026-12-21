import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, readWorks, catalog, firstWork, workDay } from './creator.js';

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

test('first work uses recorded dates, never tab order or last edits', async () => {
    const { report } = await read({loadWorldInfo: () => ({entries:{}, created_at:'2024-05-06'})}, [
        [{id:'a.png', name:'甲', card:{create_date:'2025-01-01'},extra:[]}],
        [{name:'乙'}], [{name:'丙', preset:{modified:'2020-01-01'}}],
    ]);
    assert.equal(firstWork(report.works).name, '乙');
    const saved = {key:report.works[2].key, day:'2023-02-01'};
    assert.equal(firstWork(report.works, saved).day, saved.day);
    assert.equal(firstWork(report.works.slice(0,2), saved).name, '乙');
    assert.equal(firstWork([{day:''},{day:''}]), null);
    assert.equal(workDay('2025-02-30'), '');
    assert.equal(workDay('2024-02-29'), '2024-02-29');
});
