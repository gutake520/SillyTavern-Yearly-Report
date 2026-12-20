const drawings = [
    '',
    'M53 121Q119 80 185 121T317 121 M83 109a101 101 0 0 1 196 0 M145 103a36 36 0 0 1 72 9 M182 47v-21 M126 60l-15-17 M233 60l16-16 M99 144h162 M148 160h64',
    'M155 120a53 53 0 1 1 0-91h42a49 49 0 0 1 0 98h-32l-42 20 7-26 M205 75q74-24 79 27t-17 39l10 21-37-14q-49 5-51-21 M139 72h50 M139 88h27',
    'M180 64q-45-32-112-25v97q58-7 112 22 50-29 112-22V39q-67-7-112 25v94 M85 65q42-1 74 17 M85 85q42-1 74 17 M202 82q31-18 72-17 M202 102q31-17 72-17',
    'M110 39h140q10 0 10 10v89q0 10-10 10H110q-10 0-10-10V49q0-10 10-10 M100 68h160 M138 25v28 M222 25v28 M143 105l24 20 45-39',
    'M210 26A66 66 0 1 0 257 120Q176 128 210 26 M234 36v38 M215 55h38 M92 129q28-24 53 0t58 0 M74 146h148',
    'M180 149C35 69 147 3 180 59 213 3 325 69 180 149Z M88 121Q5 171 187 117T272 47',
    'M88 96a92 29-18 1 0 184-12 92 29-18 1 0-184 12 M132 37a63 63 0 1 0 96 0 M180 45v47l30 14 M102 40h28v27',
    'M109 94a72 72 0 1 1 24 49 M87 73l22 25 28-24 M162 89h36 M180 71v36',
    'M83 92Q102 64 146 85C125 44 168 29 180 61 192 29 235 44 214 85Q258 64 277 92L180 153Z M83 92l97 26 97-26',
    'M180 17l23 45 51 8-37 36 8 51-45-24-45 24 8-51-37-36 51-8Z M180 44v60 M151 83h58',
    'M102 76l78-51 78 51v77H102Z M102 76l78 50 78-50 M102 153l60-40 M258 153l-60-40 M155 72h50 M166 86h28',
];
const star = (x, y) =>
    '<path transform="translate(' +
    x +
    ' ' +
    y +
    ')" fill="currentColor" stroke="none" d="M0-10Q0 0 8 0Q0 0 0 10Q0 0-8 0Q0 0 0-10"/>';
export function art(i) {
    const cover = `<defs><linearGradient id="sea" x2="1" y2="1"><stop stop-color="#fafefe"/><stop offset="1" stop-color="#d2f4f2"/></linearGradient></defs>
    <g transform="rotate(-11 170 181)">
    <path fill="url(#sea)" d="M88 146L162 89Q169 83 176 89L250 146V232H88Z"/>
    <path fill="#ffffffba" d="M107 178V128H232V178"/>
    <path fill="url(#sea)" d="M88 146L169 200 250 146V232Q250 237 245 237H93Q88 237 88 232Z"/>
    <path fill="url(#sea)" d="M90 235L162 187Q169 182 176 187L248 235Z"/>
    <path fill="#ffc9ce" stroke="none" d="M169 162C146 145 165 140 169 148 174 140 192 145 169 162"/></g>
    <ellipse cx="172" cy="194" rx="153" ry="36" transform="rotate(-18 172 194)" stroke-width=".45"/>
    <path stroke-dasharray="4 5" class="trail" d="M142 174C139 105 245 114 222 70C203 42 185 97 241 83Q261 79 274 51"/>
    <g class="plane" fill="#ffffffaa"><path d="M255 31L321 10 287 54 274 46 269 55 269 39Z M269 39L321 10 274 46 269 55"/></g>`;
    return `<svg class="art" aria-hidden="true" viewBox="0 0 360 ${i ? 180 : 270}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${i ? '<path d="' + drawings[i] + '"/>' : cover}${star(61, 92)}${star(297, i ? 58 : 216)}</svg>`;
}
