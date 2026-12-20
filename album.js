// Local-only appearance settings. Store a resized copy without the original file metadata.
const key = 'st-annual-look-v1';
const presets = ['#e1f6ff', '#d2f2df', '#ffe0e9', '#e8deff', '#ffebc9', '#dbe1ea'];
export function appearance(dialog, panel, close) {
    let look = {};
    try {
        look = JSON.parse(localStorage.getItem(key)) || {};
    } catch {}
    function apply() {
        const color = /^#[a-f0-9]{6}$/i.test(look.color) ? look.color : null;
        const photo = /^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(look.photo) ? look.photo : null;
        dialog.classList.toggle('photo', !!photo);
        dialog.classList.toggle('tinted', !!color && !photo);
        dialog.style.setProperty('--tint', color || presets[0]);
        dialog.style.setProperty('--picture', photo ? 'url("' + photo + '")' : 'none');
        dialog.style.setProperty('--veil', Math.min(0.92, Math.max(0.12, Number(look.veil) || 0.58)));
    }
    apply();
    return function open() {
        panel.innerHTML = `<h2>背景</h2><div class="swatches">${presets.map((c, i) => `<button style="background:${c}" aria-label="${['冰蓝', '薄荷', '樱粉', '藤紫', '杏黄', '雾灰'][i]}" data-color="${c}"></button>`).join('')}</div>
        <label>自定义颜色 <input type="color" value="${dialog.style.getPropertyValue('--tint')}"></label>
        <input type="file" hidden accept="image/png,image/jpeg,image/webp,image/avif">
        <button class="pill" id="upload">从相册选择背景图</button>
        <label id="veil">白色蒙层 <input type="range" min="12" max="92" value="${Math.round(100 * Number(dialog.style.getPropertyValue('--veil')))}"></label>
        <p class="note">框内完整显示，框外放大虚化。背景保存在本机浏览器，选择颜色会替换图片。</p>
        <p role="status"></p><div class="actions"><button id="reset">恢复默认</button><button class="pill" id="done">完成</button></div>`;
        const find = (s) => panel.querySelector(s),
            picker = find('[type=color]'),
            file = find('[type=file]'),
            status = find('[role=status]');
        const update = () => {
            apply();
            find('#veil').hidden = !look.photo;
            status.textContent = '';
            try {
                localStorage.setItem(key, JSON.stringify(look));
            } catch {
                status.textContent = '浏览器存储空间不足，本次生效。';
            }
        };
        find('#veil').hidden = !look.photo;
        for (const b of panel.querySelectorAll('[data-color]'))
            b.onclick = () => {
                picker.value = b.dataset.color;
                look = { color: picker.value };
                update();
            };
        picker.oninput = () => {
            look = { color: picker.value };
            update();
        };
        find('[type=range]').oninput = (e) => {
            look.veil = e.target.value / 100;
            update();
        };
        find('#upload').onclick = () => file.click();
        file.onchange = async () => {
            const f = file.files[0];
            if (!f) return;
            const url = URL.createObjectURL(f);
            try {
                status.textContent = '正在处理图片…';
                if (!/^image\/(png|jpeg|webp|avif)$/.test(f.type)) throw Error();
                const img = new Image();
                img.src = url;
                await img.decode();
                if (!file.isConnected) return;
                const canvas = document.createElement('canvas'),
                    scale = Math.min(1, 1600 / Math.max(img.width, img.height));
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                const g = canvas.getContext('2d');
                g.fillStyle = '#fff';
                g.fillRect(0, 0, canvas.width, canvas.height);
                g.drawImage(img, 0, 0, canvas.width, canvas.height);
                look = {
                    photo: canvas.toDataURL('image/jpeg', 0.87),
                    veil: Number(find('input[type=range]').value) / 100,
                };
                update();
            } catch {
                status.textContent = '图片读取失败，请换一张 JPG、PNG 或 WebP 图片。';
            } finally {
                URL.revokeObjectURL(url);
                file.value = '';
            }
        };
        find('#reset').onclick = () => {
            look = {};
            update();
            open();
        };
        find('#done').onclick = close;
    };
}

// Store PNG files directly in a UTF-8 ZIP. PNG data is already compressed.
const crcTable = Uint32Array.from({ length: 256 }, (_, x) => {
    for (let k = 0; k < 8; k++) x = (x >>> 1) ^ (x & 1 ? 0xedb88320 : 0);
    return x;
});
export async function archive(files) {
    const body = [],
        directory = [];
    let offset = 0,
        size = 0;
    for (const file of files) {
        const bytes = new Uint8Array(await file.blob.arrayBuffer()),
            name = new TextEncoder().encode(file.name);
        let crc = -1;
        for (const b of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
        const record = new DataView(new ArrayBuffer(30));
        const short = (i, v) => record.setUint16(i, v, true),
            long = (i, v) => record.setUint32(i, v, true);
        long(0, 0x04034b50);
        short(4, 20);
        short(6, 2048);
        short(12, 33);
        long(14, ~crc);
        long(18, bytes.length);
        long(22, bytes.length);
        short(26, name.length);
        body.push(record, name, file.blob);
        const entry = new DataView(new ArrayBuffer(46));
        entry.setUint32(0, 0x02014b50, true);
        entry.setUint16(4, 20, true);
        new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(record.buffer, 4));
        entry.setUint32(42, offset, true);
        directory.push(entry, name);
        size += 46 + name.length;
        offset += 30 + name.length + bytes.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, size, true);
    end.setUint32(16, offset, true);
    return new Blob([...body, ...directory, end], { type: 'application/zip' });
}

async function embedAvatar(img) {
    try {
        await img.decode();
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        c.getContext('2d').drawImage(
            img,
            (img.naturalWidth - side) / 2,
            (img.naturalHeight - side) / 2,
            side,
            side,
            0,
            0,
            128,
            128,
        );
        img.src = c.toDataURL();
    } catch {
        img.remove();
    }
}

export async function renderPage(root, html, index) {
    if (index < 0 || index > 10) throw Error();
    const live = root.querySelector('dialog');
    const sheet = document.createElement('div');
    sheet.className = 'print ' + live.className;
    sheet.style.cssText = live.style.cssText;
    sheet.setAttribute('open', '');
    sheet.innerHTML = `<article><header><span>SillyTavern</span>年度回忆</header><main>${html}</main><footer>${String(index + 1).padStart(2, '0')}　/　11</footer></article>`;
    sheet.querySelectorAll('button,.actions').forEach((x) => x.remove());
    if (index === 10) sheet.querySelector('.copy .note:last-child')?.remove();
    const style = document.createElement('style');
    style.textContent =
        Array.from(root.querySelector('link').sheet.cssRules, (x) => x.cssText)
            .join('\n')
            .replace(/\bdialog\b/g, '.print') +
        `
    .print[open]{position:relative;inset:auto;margin:0;border-radius:0;display:flex;width:400px;height:auto;min-height:820px;padding:16px;}
    .print *{animation:none!important}
    .print article{padding:14px 20px;min-height:788px}
    .print main{display:flex;flex:auto;overflow:visible}
    .print section{width:100%;min-height:680px;gap:16px}
    .print footer{font-size:13px;letter-spacing:2px}
    .print .art{height:148px}
    .print .cover .art{height:262px}
    .print .year{font-size:104px}
    .print h1{font-size:32px}
    .print .cover p{font-size:14px}
    .print b{font-size:29px}`;
    sheet.prepend(style);
    const holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-9000px;top:0;visibility:hidden';
    const scope = holder.attachShadow({ mode: 'open' });
    scope.append(sheet);
    document.body.append(holder);
    let height;
    try {
        await Promise.all([...sheet.querySelectorAll('img')].map(embedAvatar));
        height = Math.ceil(sheet.getBoundingClientRect().height);
    } finally {
        holder.remove();
    }
    if (!height || height > 4000) throw Error();
    const xml = new XMLSerializer().serializeToString(sheet);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="${height * 3}" viewBox="0 0 400 ${height}"><foreignObject width="400" height="${height}">${xml}</foreignObject></svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = height * 3;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return new Promise((resolve, reject) =>
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error())), 'image/png'),
    );
}
