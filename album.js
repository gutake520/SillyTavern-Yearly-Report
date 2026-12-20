// Local-only appearance settings. Store a resized copy without the original file metadata.
const key = 'st-annual-look-v1';
const presets = ['#e1f6ff', '#d2f2df', '#ffe0e9', '#e8deff', '#ffebc9', '#dbe1ea'];
export function appearance(dialog, panel, close) {
    let look = {};
    try {
        look = JSON.parse(localStorage.getItem(key)) || {};
    } catch {}
    function place() {
        const x = Math.min(1, Math.max(0, Number(look.x ?? 0.5)));
        const y = Math.min(1, Math.max(0, Number(look.y ?? 0.5)));
        dialog.style.setProperty('--focus', x * 100 + '% ' + y * 100 + '%');
        dialog.style.setProperty('--zoom', Math.max(1, Math.min(3, Number(look.zoom) || 1)));
    }
    function persist(status) {
        try {
            localStorage.setItem(key, JSON.stringify(look));
        } catch {
            status.textContent = '浏览器存储空间不足，本次生效。';
        }
    }
    function adjust(done) {
        const frame = dialog.querySelector('article');
        const photo = new Image();
        photo.src = look.photo;
        panel.innerHTML = `<div id="move-photo" tabindex="0" aria-label="拖动照片或用方向键调整位置">
            <span role="status">拖动照片调整位置</span>
        </div>
        <div class="crop-tools">
            <label>缩放 <input type="range" min="100" max="300" step="1" value="${Math.round((look.zoom || 1) * 100)}"><output></output></label>
            <div class="actions"><button id="center">恢复居中</button><button id="position-done" class="pill">完成</button></div>
        </div>`;
        const area = panel.querySelector('#move-photo');
        const slider = panel.querySelector('input');
        const status = area.querySelector('span');
        let drag;
        function preview() {
            place();
            panel.querySelector('output').textContent = slider.value + '%';
        }
        function move(dx, dy) {
            if (!photo.naturalWidth) return;
            const w = frame.clientWidth, h = frame.clientHeight;
            const scale = Math.max(w / photo.naturalWidth, h / photo.naturalHeight) * slider.value / 100;
            // A percentage is a fraction of the excess size after cover and zoom.
            const shift = (v, delta, excess) => excess < 0.5 ? 0.5 :
                Math.min(1, Math.max(0, (v ?? 0.5) - delta / excess));
            look.x = shift(look.x, dx, photo.naturalWidth * scale - w);
            look.y = shift(look.y, dy, photo.naturalHeight * scale - h);
            place();
        }
        area.onpointerdown = e => {
            if (!e.isPrimary || e.button !== 0) return;
            area.setPointerCapture(e.pointerId);
            drag = e;
        };
        area.onpointermove = e => {
            if (drag?.pointerId !== e.pointerId) return;
            move(e.clientX - drag.clientX, e.clientY - drag.clientY);
            drag = e;
        };
        area.onlostpointercapture = e => {
            if (drag?.pointerId !== e.pointerId) return;
            drag = null;
            persist(status);
        };
        area.onkeydown = e => {
            const delta = {ArrowLeft:[-12,0], ArrowRight:[12,0], ArrowUp:[0,-12], ArrowDown:[0,12]}[e.key];
            if (!delta) return;
            e.preventDefault();
            move(...delta);
            persist(status);
        };
        slider.oninput = () => {
            look.zoom = slider.value / 100;
            preview();
        };
        slider.onchange = () => persist(status);
        panel.querySelector('#center').onclick = () => {
            look.x = look.y = 0.5;
            look.zoom = 1;
            slider.value = 100;
            preview();
            persist(status);
        };
        panel.querySelector('#position-done').onclick = () => {
            persist(status);
            done();
        };
        preview();
        area.focus({preventScroll:true});
    }
    function apply() {
        place();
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
        <button class="pill" id="position">调整图片位置</button>
        <label id="veil">白色蒙层 <input type="range" min="12" max="92" value="${Math.round(100 * Number(dialog.style.getPropertyValue('--veil')))}"></label>
        <p class="note">默认居中铺满，可拖动和缩放。背景保存在本机浏览器，选择颜色会替换图片。</p>
        <p role="status"></p><div class="actions"><button id="reset">恢复默认</button><button class="pill" id="done">完成</button></div>`;
        const find = (s) => panel.querySelector(s),
            picker = find('[type=color]'),
            file = find('[type=file]'),
            status = find('[role=status]');
        const update = () => {
            apply();
            find('#position').hidden = find('#veil').hidden = !look.photo;
            status.textContent = '';
            persist(status);
        };
        find('#position').hidden = find('#veil').hidden = !look.photo;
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
        find('#position').onclick = () => adjust(open);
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
                adjust(open);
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
