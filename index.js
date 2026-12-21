import { catalog, readWorks, firstWork, workDay } from './creator.js';
import { appearance, renderPage } from './album.js';
import { latest, scan, phrases } from './stats.js';
import { art } from './art.js';

const esc = (value) =>
    String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
const fmt = (n) => n.toLocaleString('zh-CN');
const date = (time) =>
    new Date(time).toLocaleString('zh-CN', {
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
    });
const pad = (n) => String(n).padStart(2, '0');
const context = () => SillyTavern.getContext();
const host = document.createElement('div');
const root = host.attachShadow({ mode: 'open' });
root.innerHTML = `<link rel="stylesheet" href="${new URL('./style.css', import.meta.url).href}">
<dialog aria-label="酒馆年度回忆"><article><header>
<svg width="32" height="27" viewBox="0 0 36 28" fill="none" stroke="currentColor"><path d="M25 12C25-3-4 1 4 16L2 22 8 19Q12 21 16 19"/><path d="M30 23C46 8 10 8 18 21Q20 25 27 24L33 27Z"/></svg>
<span>SillyTavern</span>
<button data-do="theme" aria-label="切换背景"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M12 2a10 10 0 1 0 0 20c4 0-1-6 4-6 9 0 6-14-4-14Z"/><g fill="currentColor"><circle cx="7" cy="10" r="1"/><circle cx="11" cy="6.5" r="1"/><circle cx="16" cy="8" r="1"/></g></svg></button>
<button data-do="download" aria-label="下载报告"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5"/></svg></button><button data-do="music" aria-label="播放或暂停音乐" aria-pressed="false"><svg width="30" height="30" viewBox="0 0 32 32" stroke="currentColor" fill="none"><circle cx="16" cy="16" r="15"/><path d="M8 14v4m4-8v12m4-16v20m4-15v10m4-8v6"/></svg></button>
<button data-do="close" aria-label="关闭">×</button></header>
<main aria-live="polite"></main><footer></footer></article><aside hidden></aside></dialog>`;
const $ = (s) => root.querySelector(s);
const dialog = $('dialog'),
    main = $('main'),
    footer = $('footer');
let year = latest(),
    page = 0,
    r,
    controller,
    mode = '',
    audio,
    timer;
const button = (action, label) => `<button class="pill" data-do="${action}">${label}</button>`;
const metric = (n, label) => `<p><b>${n}</b>${label}</p>`;
const note = (t) => `<p class="note">${t}</p>`;
const name = (p) => esc(p.name);
function music() {
    if (audio) {
        clearInterval(timer);
        audio.close();
        audio = null;
    } else {
        audio = new AudioContext();
        const notes = [
            293.66, 440, 554.37, 659.25, 493.88, 440, 329.63, 0, 246.94, 369.99, 440, 587.33, 554.37, 329.63,
            293.66, 0,
        ];
        let step = 0;
        const play = () => {
            const f = notes[step++ % notes.length];
            if (!f) return;
            const osc = audio.createOscillator(),
                gain = audio.createGain(),
                t = audio.currentTime;
            osc.frequency.value = f;
            gain.gain.setValueAtTime(0, t);
            gain.gain.linearRampToValueAtTime(0.045, t + 0.09);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
            osc.connect(gain).connect(audio.destination);
            osc.start();
            osc.stop(t + 3.3);
        };
        play();
        timer = setInterval(play, 780);
    }
    $('[data-do=music]').setAttribute('aria-pressed', String(!!audio));
}
const maskKey = 'st-annual-mask-v1';
let masked = false;
try {
    masked = localStorage.getItem(maskKey) === '1';
} catch {}

// The replacement has no dependence on the message, including its length.
function mosaic() {
    let cells = '';
    for (let y = 0; y < 3; y++) {
        for (let x = 0; x < 26; x++) {
            const opacity = [0.21, 0.38, 0.49, 0.27, 0.57, 0.32, 0.44][
                (x * x + 3 * x + y * 5 + x * y * 2) % 7
            ];
            cells += `<rect x="${x * 6}" y="${y * 6}" width="6.1" height="6.1" opacity="${opacity}"/>`;
        }
    }
    return `<svg class="mosaic" role="img" aria-label="消息已遮挡" viewBox="0 0 156 18" fill="currentColor">${cells}</svg>`;
}
const pixels = mosaic();
function quote(text) {
    const hint = masked ? '恢复全部消息原文' : '遮挡全部消息原文';
    return `<div class="excerpt"><p>「${masked ? pixels : esc(text)}」</p>
    <button type="button" data-do="mask" title="${hint}" aria-label="${hint}" aria-pressed="${masked}">
    <svg width="19" height="19" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.3" fill="${masked ? 'currentColor' : 'none'}" aria-hidden="true">
    <path d="M10 4Q11 13 18 14Q11 15 10 23Q9 15 2 14Q9 13 10 4Z"/>
    <path d="M19 1Q19 6 23 6Q19 6 19 11Q19 6 15 6Q19 6 19 1Z"/></svg></button></div>`;
}
function toggleMask() {
    masked = !masked;
    try {
        localStorage.setItem(maskKey, masked ? '1' : '0');
    } catch {}
    const excerpt = main.querySelector('.excerpt');
    if (excerpt) excerpt.outerHTML = quote(page === 1 ? r.first.text : r.late.text);
    if (!panel.hidden) downloads();
}

let creator = false, chapters = [], selection;
const totalPages = () => creator ? chapters.length + 1 : 11;
const selectionKey = 'st-creator-selection-v1';
const categories = ['角色卡', '世界书', '预设'];
const creatorCover = () => '<div><small>作 品 集</small><h1>酒馆创作回忆</h1><p>你写下的人物、故事与世界。</p></div>' + art(0);
const originKey = 'st-creator-origin-v1';
function originBody(first) {
    const day = first?.day?.split('-');
    const when = day ? day[0] + '年' + Number(day[1]) + '月' + Number(day[2]) + '日' : '创作日期待补充';
    const intro = first ? '<p>' + (first.confirmed ? '你创作的第一件作品' :
        day ? '酒馆记录中最早的作品' : '你选中的作品') + '</p>' +
        metric('「' + name(first) + '」', when) : '<p>你的第一件作品叫什么？</p>';
    return intro + '<p>你还记得你的初心吗？</p>' +
        button('origin', first?.confirmed ? '修改作品与日期' : '确认作品与日期');
}
function editOrigin() {
    const { works, origin } = r;
    const labels = works.map((w, i) => '<option value="' + i + '">' + categories[w.type] +
        ' · ' + name(w) + (w.type === 0 ? ' (' + esc(w.id) + ')' : '') + '</option>');
    panel.innerHTML = '<h2>第一件作品</h2>' + note('酒馆记录的日期可能是导入日期。你可以在这里补充或修改，不会改动原作。') +
        '<select class="origin-field" aria-label="第一件作品">' + labels.join('') + '</select>' +
        '<label>创作日期<input class="origin-field" type="date"></label>' +
        '<div class="actions">' + button('dismiss', '取消') + button('setOrigin', '保存') + '</div>';
    const select = panel.querySelector('select'), input = panel.querySelector('input');
    const refresh = () => {
        const work = works[select.selectedIndex];
        input.value = work.key === origin?.key ? origin.day : work.day;
    };
    select.selectedIndex = Math.max(0, works.findIndex(w => w.key === origin?.key));
    select.onchange = refresh;
    refresh();
    panel.querySelector('[data-do=setOrigin]').onclick = () => {
        const saved = { key: works[select.selectedIndex].key, day: workDay(input.value) };
        r.origin = firstWork(works, saved);
        try { context().accountStorage?.setItem(originKey, JSON.stringify(saved)); } catch {}
        chapters = creatorPages(r);
        closePanel();
        draw();
    };
}
function creatorPages(data) {
    const { roles, independent, presets, total, parts, longest, most, books } = data;
    const pages = [];
    const add = (id, title, body) => pages.push([title, body, id]);
    const list = (items, unit) => items.map(([label, value]) =>
        '<div class="row"><span>' + esc(label) + '</span>' + fmt(value) + ' ' + unit + '</div>').join('');
    add(1, '初心', originBody(data.origin));
    add(2, '笔下众生', metric(roles.length + independent + presets + ' 件作品', '收录在你的作品集里') +
        list([['角色卡', roles.length], ['独立世界书', independent], ['预设', presets]].filter(x => x[1]), '件'));
    add(3, '落笔成书', metric(fmt(total) + ' 字', '你在这些作品里写下的文字') +
        (total >= 1000 ? '<p>相当于 ' + (total / 100000).toLocaleString('zh-CN', { maximumSignificantDigits: 3 }) + ' 本十万字小说</p>' : ''));
    if (roles.length) add(6, '偏爱', '<p>连同开场白与角色世界书</p>' +
        list(roles.slice(0, 3).map(c => [c.name, c.total]), '字'));
    if (parts[0]) add(5, '千面人生', metric(fmt(parts[0]) + ' 字', '平均每张卡 ' + fmt(Math.round(parts[0] / roles.length)) + ' 字人设') +
        metric(fmt(longest.profile) + ' 字', '「' + name(longest) + '」的人设最长'));
    if (data.greetings) add(4, '故事伊始', metric(fmt(data.greetings) + ' 段', '开场白共 ' + fmt(parts[1]) + ' 字') +
        metric(fmt(most.n) + ' 段', '「' + name(most) + '」的开场白最多'));
    if (books) add(7, '构筑世界', metric(books + ' 本世界书', '角色关联 ' + (books - independent) + ' 本 · 独立 ' + independent + ' 本') +
        metric(fmt(data.nEntries) + ' 条', '世界书正文共 ' + fmt(parts[2]) + ' 字'));
    if (presets) add(8, '造物法则', metric(presets + ' 个预设', '共写下 ' + fmt(data.nPrompts) + ' 条提示词') +
        metric(fmt(parts[3]) + ' 字', '提示词总字数'));
    if (total) add(9, '创作天平', parts.map((n, i) => n ?
        '<div class="balance"><div class="row">' + ['人设','开场白','世界书','预设'][i] + '<span></span>' +
        fmt(n) + ' 字　' + (100 * n / total).toFixed(1) + '%</div><div style="width:' + (100 * n / total) + '%"></div></div>' : '').join(''));
    add(10, '创作印记', data.titles.map(t => '<b>' + t + '</b>').join('') +
        '<div class="actions">' + button('share', '匿名分享卡') + button('home', '回到封面') + '</div>');
    return pages;
}

async function pickWorks() {
    mode = 'picker';
    display('<p>正在整理作品列表…</p>');
    const ctx = context();
    const request = controller = new AbortController();
    let groups;
    try { groups = await catalog(ctx); }
    catch {
        if (!request.signal.aborted) display(note('未能读取作品列表，请刷新酒馆后再试。') + button('home', '返回'));
        return;
    }
    if (request.signal.aborted) return;
    if (!selection) {
        let saved;
        try { saved = JSON.parse(ctx.accountStorage?.getItem(selectionKey) ?? 'null'); } catch {}
        selection = groups.map((group, i) => new Set((group ?? []).filter(x => saved?.[i]?.includes?.(x.id)).map(x => x.id)));
    }
    let tab = groups.findIndex(g => g?.length);
    if (tab < 0) tab = 0;
    display('<h2>选择作品</h2><div class="tabs">' + categories.map((t,i) =>
        '<button data-tab="' + i + '">' + t + '</button>').join('') + '</div>' +
        '<input type="search" aria-label="搜索作品" placeholder="搜索作品名称或文件名">' +
        '<div class="items"></div><p class="note hint"></p><div class="actions">' +
        button('home', '返回') + button('build', '生成回忆') + '</div>', 'picker');
    const items = $('.items'), search = $('.picker input'), submit = $('[data-do=build]');
    const tabs = [...root.querySelectorAll('.tabs button')];
    function update() {
        const count = selection.reduce((n, set) => n + set.size, 0);
        submit.disabled = !count;
        submit.textContent = '生成回忆 · ' + count;
        tabs.forEach((el, i) => {
            el.textContent = categories[i] + ' ' + selection[i].size;
            el.setAttribute('aria-pressed', String(i === tab));
        });
    }
    function show() {
        const q = search.value.toLowerCase().trim();
        const group = groups[tab];
        $('.hint').textContent = ['角色卡含开场白和关联世界书。', '选择独立作品，重复的世界书只统计一次。', '统计已保存的聊天补全预设。'][tab];
        items.innerHTML = group?.map(({ id, name }, i) => {
            if (!(name + ' ' + id).toLowerCase().includes(q)) return '';
            return '<label class="row"><input type="checkbox" data-index="' + i + '" ' +
                (selection[tab].has(id) ? 'checked' : '') + '>' +
                (tab === 0 ? '<img loading="lazy" alt="" src="/thumbnail?type=avatar&amp;file=' + encodeURIComponent(id) + '">' : '') +
                '<span>' + esc(name) + (tab === 0 ? '<small>' + esc(id) + '</small>' : '') + '</span></label>';
        }).join('') || note(!group ? '当前酒馆未提供此列表' : q ? '没有匹配的作品' : '暂无作品');
        items.scrollTop = 0;
        update();
    }
    tabs.forEach((el, i) => el.onclick = () => { tab = i; search.value = ''; show(); });
    search.oninput = show;
    items.addEventListener('error', e => { if (e.target.matches('img')) e.target.hidden = true; }, true);
    items.onchange = e => {
        const id = groups[tab][e.target.dataset.index].id;
        if (e.target.checked) selection[tab].add(id);
        else selection[tab].delete(id);
        update();
    };
    submit.onclick = async () => {
        const chosen = groups.map((group, i) => (group ?? []).filter(x => selection[i].has(x.id)));
        const { signal } = request;
        mode = 'scan';
        display(art(3) + '<p>正在翻阅作品…</p><small></small>' + button('cancel', '取消'));
        try {
            const { report, warnings } = await readWorks(ctx, chosen, signal, (n, total) => {
                $('small').textContent = n + ' / ' + total;
            });
            if (signal.aborted) return;
            if (report) {
                r = report;
                let saved;
                try { saved = JSON.parse(ctx.accountStorage?.getItem(originKey) ?? 'null'); } catch {}
                r.origin = firstWork(r.works, saved);
                chapters = creatorPages(r);
                try { ctx.accountStorage?.setItem(selectionKey, JSON.stringify(chosen.map(g => g.map(x => x.id)))); } catch {}
            }
            if (warnings.length || !report) {
                display('<h2>部分作品未能读取</h2>' + warnings.map(w => note(esc(w))).join('') +
                    (report ? button('continue', '查看已有结果') : '') + button('pick', '重新选择'));
            } else actions.continue();
        } catch {
            if (!signal.aborted) display(note('无法生成创作回忆，请检查作品数据。') + button('pick', '重新选择'));
        }
    };
    show();
}

function content(index = page) {
    if (creator) return chapters[index - 1];
    const p = r.longest,
        first = r.first;
    switch (index) {
        case 1:
            return [
                '初见',
                metric(
                    date(first.time),
                    first.user ? '你在「' + name(first) + '」写下' : '「' + name(first) + '」里的第一句',
                ) +
                    quote(first.text),
            ];
        case 2:
            return [
                '相逢',
                metric(r.people.length + ' 张角色卡', '在这一年与你相遇') +
                    metric(
                        r.started + ' 段新对话',
                        '含往年延续的故事，共 ' + r.chats + ' 段，涉及 ' + r.groups + ' 个群聊',
                    ),
            ];
        case 3:
            return [
                '字里行间',
                metric(
                    fmt(r.chars) + ' 字',
                    r.chars < 1000
                        ? '故事才刚刚开始。'
                        : '约合 ' + (r.chars / 100000).toFixed(2) + ' 本十万字的小说',
                ) +
                    '<p>你写下 ' +
                    fmt(r.sent) +
                    ' 条消息<br>收到了 ' +
                    fmt(r.received) +
                    ' 条回应</p>',
            ];
        case 4:
            return [
                '朝朝暮暮',
                metric(r.days.size + ' 天', '最长连续聊了 ' + r.streak + ' 天') +
                    '<div class="grid">' +
                    r.months
                        .map(
                            (n, i) =>
                                `<div style="background:rgba(88,186,191,${0.04 + (0.38 * n) / Math.max(...r.months, 1)})">${i + 1}月<strong>${n}天</strong></div>`,
                        )
                        .join('') +
                    '</div>',
            ];
        case 5:
            return [
                '夜猫子',
                r.sent
                    ? metric(pad(r.peak) + ':00', '你最常在这个时段发消息') +
                      '<p>凌晨零点到六点，你发了 ' +
                      fmt(r.night) +
                      ' 条。<br>最晚的那条在 ' +
                      date(r.late.time) +
                      '</p>' +
                      quote(r.late.text)
                    : '这一年，还没有找到你的发言。',
            ];
        case 6:
            return [
                '偏爱',
                r.people
                    .slice(0, 3)
                    .map(
                        (c, i) =>
                            `<div class="row">0${i + 1}<img alt="" src="/thumbnail?type=avatar&amp;file=${encodeURIComponent(c.avatar)}"><span>${name(c)}</span>${fmt(c.count)} 条</div>`,
                    )
                    .join('') || '今年还没有单聊记录。',
            ];
        case 7:
            return [
                '念念不忘',
                p?.days.size
                    ? metric(
                          name(p),
                          '你在 ' + p.days.size + ' 天里找过对方，新开了 ' + p.started + ' 段对话。',
                      ) +
                      (r.reunion
                          ? '<p>久别重逢<br>时隔 ' +
                            r.reunion.gap +
                            ' 天，你又一次敲响了<br>「' +
                            name(r.reunion) +
                            '」的门。</p>'
                          : '')
                    : '还没有可以统计的单聊发言。',
            ];
        case 8:
            return [
                '再来一次',
                metric('约 ' + fmt(r.rerolls) + ' 次', '你留下了故事的其他可能') +
                    (r.max
                        ? '<p>和「' + esc(r.maxName) + '」的某一句<br>最多留下 ' + r.max + ' 个额外版本。</p>'
                        : ''),
            ];
        case 9:
            return [
                '爱意表达',
                phrases
                    .map((w, i) => `<div class="row">「${w}」<span></span>${fmt(r.words[i])} 次</div>`)
                    .join('') +
                    (r.love?.words ? '<p>单聊里，你对「' + name(r.love) + '」说得最多。</p>' : ''),
            ];
        case 10:
            return [
                '年度印记',
                r.titles.map((t) => '<b>' + t + '</b>').join('') +
                    '<p class="period">' + year + ' 年 1 月 1 日 至 ' + date(r.until) + '</p>' +
                    '<div class="actions">' +
                    button('share', '保存年度分享卡') +
                    button('home', '回到封面') +
                    '</div>',
            ];

    }
}
function display(html, cls = '') {
    main.innerHTML = '<section class="' + cls + '">' + html + '</section>';
    main.scrollTop = 0;
    footer.innerHTML = '';
    for (const control of root.querySelectorAll('[data-do=theme],[data-do=download]'))
        control.hidden = !!mode;
}
function draw() {
    mode = '';
    if (creator) {
        if (!page) display(creatorCover() + button('pick', r ? '重新选择作品' : '选择作品　→') +
            (r ? button('continue', '查看上次结果') : note('不限年份 · 仅统计勾选的作品')), 'cover');
        else display(creatorBody(page));
    } else if (!page) {
        const opts = Array.from({ length: latest() - 2022 }, (_, i) => latest() - i)
            .map((y) => `<option ${year === y ? 'selected' : ''}>${y}</option>`)
            .join('');
        display(
            `<div><div class="year">${year}</div><h1>酒馆年度回忆</h1><p>这一年，我们在字里行间相遇。</p></div>${art(0)}${button('start', '开启回忆　→')}<label class="note">查看年份 <select aria-label="查看年份">${opts}</select></label>`,
            'cover',
        );
    } else {
        const [title, body] = content();
        display(
            `<small>${year}　/　${pad(page + 1)}</small><h2>${title}</h2>${art(page)}<div class="copy">${body}</div>`,
        );
    }
    footer.innerHTML =
        (page ? '<button data-do="prev" aria-label="上一页">‹</button>' : '') +
        '<span>' +
        Array.from({ length: totalPages() }, (_, i) => '<i class="' + (i === page ? 'on' : '') + '"></i>').join('') +
        '</span>' +
        (page && page < totalPages() - 1 ? '<button data-do="next" aria-label="下一页">›</button>' : '');
}
async function start() {
    mode = 'scan';
    controller = new AbortController();
    const { signal } = controller;
    display(art(0) + '<p>正在翻阅聊天记录…</p><small></small>' + button('cancel', '取消扫描'));
    try {
        const data = await scan(context(), year, signal, (n, total) => {
            if (!signal.aborted) $('small').textContent = n + ' / ' + total;
        });
        if (signal.aborted) return;
        r = data;
        const warn =
            (r.skipped ? '读取失败 ' + r.skipped + ' 项。' : '') +
            (r.invalid ? '时间无效 ' + r.invalid + ' 条。' : '');
        if (!r.first || warn) {
            display(
                art(3) +
                    '<p>' +
                    (r.first ? '部分记录未计入' : '没有找到这一年的有效聊天') +
                    '</p>' +
                    note(warn || '请确认当前账号、年份，以及聊天是否已经保存。') +
                    (r.first ? button('continue', '查看已有结果') : '') +
                    button('home', '返回封面'),
            );
        } else {
            page = 1;
            draw();
        }
    } catch {
        if (!signal.aborted) display('<p>无法读取聊天，请检查酒馆连接和版本。</p>' + button('home', '返回'));
    }
}
function share() {
    mode = 'share';
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1350;
    const g = canvas.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 900, 1350);
    bg.addColorStop(0, '#dcf7f6');
    bg.addColorStop(0.5, '#f7fcff');
    bg.addColorStop(1, '#dff1ff');
    g.fillStyle = bg;
    g.fillRect(0, 0, 900, 1350);
    g.strokeStyle = 'white';
    g.lineWidth = 3;
    g.beginPath();
    g.roundRect(44, 44, 812, 1262, 38);
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#45848d';
    const line = (str, y, size) => {
        g.font = size + 'px serif';
        g.fillText(str, 450, y, 740);
    };
    line('S i l l y T a v e r n', 155, 32);
    line(creator ? '作品集' : year, 371, creator ? 116 : 170);
    line(creator ? '酒 馆 创 作 回 忆' : '酒 馆 年 度 回 忆', 465, 54);
    g.strokeStyle = '#92ced2';
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(450, 642, 260, 60, -0.22, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#eea9b0';
    line('♥', 668, 66);
    g.fillStyle = '#386f77';
    line(r.titles[0], 875, 74);
    if (creator) {
        line(r.roles.length + ' 张角色卡　·　' + r.books + ' 本世界书　·　' + r.presets + ' 个预设', 1000, 38);
        line(fmt(r.total) + ' 字', 1087, 40);
        line('你写下的人物、故事与世界。', 1220, 31);
    } else {
        line(r.days.size + ' 天陪伴　 ·　 ' + r.people.length + ' 张角色卡', 1000, 40);
        line(fmt(r.sent + r.received) + ' 条消息', 1087, 40);
        line('这一年，我们在字里行间相遇。', 1220, 31);
    }
    const url = canvas.toDataURL('image/png');
    display(
        '<img class="share" alt="匿名分享卡" src="' +
            url +
            '">' +
            note('可长按图片保存') +
            '<div class="actions">' +
            button('back', '返回') +
            button('save', '下载图片') +
            '</div>',
    );
}
const panel = $('aside');
const downloadURLs = [];
const nativeDownloads = () => Boolean(window.__TAURITAVERN_HOST__ || window.__TAURITAVERN_MAIN_READY__);
// TT listens for event.target on document. Slots keep the real image and
// anchor visible to those listeners while leaving layout in the shadow root.
function galleryNode(node, slotName) {
    if (!nativeDownloads()) return node;
    const slot = document.createElement('slot');
    slot.name = node.slot = slotName;
    host.append(node);
    return slot;
}
let job;
function closePanel() {
    job?.abort();
    host.replaceChildren();
    // Give the browser time to open a download even if the panel closes immediately.
    for (const url of downloadURLs.splice(0)) setTimeout(() => URL.revokeObjectURL(url), 30000);
    panel.hidden = true;
    panel.replaceChildren();
    $('article').inert = false;
}
const chooseBackground = appearance(dialog, panel, closePanel);
function openPanel(show) {
    if (!panel.hidden || mode) return;
    $('article').inert = true;
    panel.hidden = false;
    show();
    panel.scrollTop = 0;
    panel.querySelector('button')?.focus({ preventScroll: true });
}
function creatorBody(i) {
    const [title, body, illustration] = content(i);
    return `<small>创作回忆　/　${pad(i + 1)}</small><h2>${title}</h2>${art(illustration)}<div class="copy">${body}</div>`;
}
function markup(i) {
    if (creator) return i ? '<section>' + creatorBody(i) + '</section>' : '<section class="cover">' + creatorCover() + '</section>';
    if (i === 0)
        return `<section class="cover"><div><div class="year">${year}</div><h1>酒馆年度回忆</h1><p>这一年，我们在字里行间相遇。</p></div>${art(0)}</section>`;
    const [title, body] = content(i);
    return `<section><small>${year}　/　${pad(i + 1)}</small><h2>${title}</h2>${art(i)}<div class="copy">${body}</div></section>`;
}
const ready = () => creator ? !!r : r?.first && r.year === year;
function downloads() {
    const full = ready();
    const count = totalPages();
    panel.innerHTML =
        (creator ? '<h2>保存创作回忆</h2>' + note('原页含作品名、日期和自选背景，匿名分享卡仅含汇总。') :
        '<h2>保存年度回忆</h2>' +
        button('privacy', masked ? '消息马赛克 · 已开启' : '消息马赛克 · 未开启') +
        note(
            (masked
                ? '双方消息原文已遮挡，角色名、头像和背景仍会显示。'
                : '原页可能含角色名、头像、聊天原文和自选背景。'),
        )) +
        button('single', '保存本页图片') +
        (full
            ? button('all', (nativeDownloads() ? '生成 ' : '直接下载 ') + count + ' 张图片') +
              note(nativeDownloads() ? '生成后点页名逐张保存到手机。' : '如提示下载多个文件，请选择允许。') + button('anon', '匿名分享卡')
            : note(creator ? '选择作品并生成回忆后可下载全部页面。' : '开启回忆并完成扫描后可连续下载全部 11 页。')) +
        button('dismiss', '返回');
}
async function savePages(all) {
    if (panel.hidden || mode || (all && !ready())) return;
    job = new AbortController();
    const { signal } = job;
    const pages = all ? Array.from({ length: totalPages() }, (_, i) => i) : [page];
    panel.innerHTML = '<h2>正在绘制</h2><p role="status"></p>' + button('dismiss', '取消');
    panel.scrollTop = 0;
    const files = [];
    const failed = [];
    for (const i of pages) {
        if (signal.aborted) return;
        panel.querySelector('p').textContent = (files.length + failed.length + 1) + ' / ' + pages.length;
        const label = pad(i + 1) + ' · ' + (i ? content(i)[0] : '封面');
        try {
            const blob = await renderPage(root, markup(i), i, totalPages(), creator ? '创作回忆' : '年度回忆');
            if (signal.aborted) return;
            const url = URL.createObjectURL(blob);
            downloadURLs.push(url);
            files.push({ url, label, filename: (creator ? '创作回忆' : year) + '-' + label.replace(' · ', '-') + '.png' });
        } catch {
            failed.push(label);
        }
    }
    if (signal.aborted) return;
    if (!files.length) {
        panel.innerHTML = note('图片生成失败，请在新版浏览器中重试。') + button('dismiss', '返回');
        return;
    }
    panel.innerHTML = '<h2 role="status">图片已生成</h2>' +
        note(nativeDownloads()
            ? '点图片下方的名称，或长按图片，在系统窗口中保存。'
            : all ? '浏览器询问下载多个文件时，请选允许。若有遗漏，点对应页名或长按图片保存。' : '可点下方按钮下载，也可长按图片保存。') +
        (failed.length ? note('生成失败：' + failed.join('、')) : '') +
        '<div class="gallery"></div>' + button('dismiss', '完成');
    const gallery = panel.querySelector('.gallery');
    const links = files.map(({ url, filename, label }) => {
        const item = document.createElement('div');
        const image = new Image();
        image.alt = label;
        image.loading = 'lazy';
        image.src = url;
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        link.textContent = all ? label + ' ↓' : '下载图片';
        item.append(galleryNode(image, 'photo-'+label.slice(0,2)), galleryNode(link, 'save-'+label.slice(0,2)));
        gallery.append(item);
        return link;
    });
    const status = panel.querySelector('h2');
    const dismiss = panel.querySelector('button');
    panel.scrollTop = 0;
    if (all && nativeDownloads()) {
        status.textContent = '已生成 ' + files.length + ' 张图片';
        return;
    }
    dismiss.textContent = '停止并关闭';
    for (let i = 0; i < links.length; i++) {
        if (signal.aborted) return;
        status.textContent = '请求下载 ' + (i + 1) + ' / ' + links.length;
        links[i].click();
        if (i + 1 < links.length) await new Promise(resolve => setTimeout(resolve, 420));
    }
    status.textContent = '已生成 ' + files.length + ' 张图片';
    dismiss.textContent = '完成';
}
dialog.addEventListener('cancel', (e) => {
    if (!panel.hidden) {
        e.preventDefault();
        closePanel();
    }
});

function go(delta) {
    if (!panel.hidden || mode || !page || page + delta >= totalPages()) return;
    page += delta;
    draw();
}
const actions = {
    pick: pickWorks,
    origin: () => openPanel(editOrigin),
    mask: toggleMask,
    privacy: toggleMask,
    theme: () => openPanel(chooseBackground),
    download: () => openPanel(downloads),
    dismiss: closePanel,
    anon: () => {
        closePanel();
        share();
    },
    single: () => savePages(false),
    all: () => savePages(true),
    start,
    music,
    share,
    back: draw,
    close: () => dialog.close(),
    cancel: () => {
        controller.abort();
        draw();
    },
    home: () => {
        page = 0;
        draw();
    },
    continue: () => {
        page = 1;
        draw();
    },
    prev: () => go(-1),
    next: () => go(1),
    save: () => {
        const a = document.createElement('a');
        a.href = $('.share').src;
        a.download = creator ? '酒馆创作回忆.png' : year + '酒馆年度回忆.png';
        a.click();
    },
};
dialog.addEventListener('click', (e) => actions[e.target.closest('button')?.dataset.do]?.());
dialog.addEventListener('change', (e) => {
    if (e.target.matches('main select')) {
        year = Number(e.target.value);
        draw();
    }
});
dialog.addEventListener('keydown', (e) => {
    if (!panel.hidden || e.target.matches('select')) return;
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
});
let touch;
main.addEventListener(
    'touchstart',
    (e) => {
        touch = e.touches[0];
    },
    { passive: true },
);
main.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.clientX,
        dy = e.changedTouches[0].clientY - touch.clientY;
    if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.6)) go(dx < 0 ? 1 : -1);
    touch = null;
});
dialog.addEventListener('close', () => {
    closePanel();
    controller?.abort();
    if (audio) music();
    selection = null;
    chapters = [];
    r = null;
    main.replaceChildren();
});
function setup() {
    const settings = document.querySelector('#extensions_settings');
    if (!settings || document.querySelector('#st-yearly-open')) return;
    document.body.append(host);
    const wrapper = document.createElement('div');
    wrapper.id = 'st-yearly-settings';
    wrapper.innerHTML = `
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>酒馆年度回忆</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="flex-container">
                    <button type="button" id="st-yearly-open" class="menu_button menu_button_icon">
                        <i class="fa-solid fa-calendar-days" aria-hidden="true"></i>
                        <span>查看年度回忆</span>
                    </button>
                    <button type="button" id="st-creator-open" class="menu_button menu_button_icon">
                        <i class="fa-solid fa-pen-nib" aria-hidden="true"></i>
                        <span>查看创作回忆</span>
                    </button>
                </div>
            </div>
        </div>`;
    for (const entry of wrapper.querySelectorAll('button')) entry.onclick = () => {
        creator = entry.id === 'st-creator-open';
        page = 0;
        draw();
        dialog.showModal();
    };
    settings.append(wrapper);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup, { once: true });
else setup();
