// The invitation pass, shared by the guest form (canvas) and the WhatsApp function (SVG renderer).
// Pure string building. `text` draws one centred line; `images` are optional data URLs
// (the browser paints the images itself, see src/pass.ts).
// Everything is vector (no picture background) and the result is saved as JPEG, so the file stays small.
export interface CardData {
  code: string;
  name: string;
  chapter: string;
  adults: number;
  kids: number;
  photo: string; // JPEG data URL, may be empty
}

export type Weight = 700 | 800;
export type DrawText = (body: string, y: number, size: number, fill: string, weight: Weight, spacing?: number) => string;

const W = 900;
const H = 1520;
const CX = W / 2;

/** Pointed arch (like a jharokha window), `pad` grows it outwards for the frame lines. */
function arch(pad: number): string {
  const l = CX - 168 - pad;
  const r = CX + 168 + pad;
  const top = 306 - pad * 1.5;
  const bottom = 668 + pad;
  const h = bottom - top;
  const w = r - l;
  const spring = top + h * 0.45;
  return `M${l} ${bottom}V${spring}C${l} ${top + h * 0.19} ${CX - w * 0.2} ${top + h * 0.15} ${CX} ${top}C${CX + w * 0.2} ${top + h * 0.15} ${r} ${top + h * 0.19} ${r} ${spring}V${bottom}Z`;
}

export const CARD = {
  W,
  H,
  logo: { x: 244, y: 38, w: 412, h: 188 },
  /** The photo fills this box and is cut to the arch. */
  photo: { x: CX - 168, y: 306, w: 336, h: 362, clip: arch(0) },
};

const GOLD = '#d4af37';
const GOLD_LIGHT = '#f6e3a1';
const CREAM = '#fff8ea';
const WINE = '#5a0c1c';
const IVORY = '#fbf4e2';

const diamond = (x: number, y: number, r: number, fill = GOLD, opacity = 1) =>
  `<path d="M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z" fill="${fill}" fill-opacity="${opacity}"/>`;

/** Eight-petal flower, the motif of the event artwork. */
const flower = (x: number, y: number, r: number, fill = GOLD_LIGHT, opacity = 1) =>
  `<g fill="${fill}" fill-opacity="${opacity}">` +
  [0, 45, 90, 135, 180, 225, 270, 315]
    .map((a) => `<ellipse cx="${x}" cy="${y - r * 0.62}" rx="${r * 0.2}" ry="${r * 0.4}" transform="rotate(${a} ${x} ${y})"/>`)
    .join('') +
  `<circle cx="${x}" cy="${y}" r="${r * 0.22}"/></g>`;

const dots = (d: string, width: number, opacity: number) =>
  `<path d="${d}" fill="none" stroke="${GOLD_LIGHT}" stroke-opacity="${opacity}" stroke-width="${width}" stroke-linecap="round" stroke-dasharray="0.1 ${width * 2.8}"/>`;

const dottedDiamond = (x: number, y: number, r: number) => dots(`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`, 3.4, 0.7) + flower(x, y, r * 0.42);

function background(): string {
  // golden rays rising behind the photo
  let rays = '';
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = (angle: number) => `${(CX + Math.cos(angle) * 430).toFixed(1)} ${(490 + Math.sin(angle) * 430).toFixed(1)}`;
    rays += `M${CX} 490L${p(a)}L${p(a + 0.05)}Z`;
  }
  // soft points of light, in fixed places
  const lights = [[96, 196, 9], [150, 322, 5], [92, 452, 6], [176, 574, 4], [78, 700, 8], [56, 870, 4], [806, 214, 6], [748, 330, 4], [824, 436, 9], [726, 566, 5], [812, 690, 6], [848, 872, 4], [64, 1010, 4], [842, 1096, 5], [70, 1290, 6], [836, 1330, 4]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#light)"/>`)
    .join('');
  // flowing dotted garlands in the top corners
  const corner = [
    ['M30 236C110 214 128 128 214 112S300 70 356 60', 0.75],
    ['M30 292C96 262 150 168 232 148S318 128 372 92', 0.5],
    ['M30 186C84 170 106 98 170 82S236 52 268 36', 0.45],
  ]
    .map(([d, o]) => dots(d as string, 3.2, o as number))
    .join('');
  const half = corner + dottedDiamond(86, 100, 36) + flower(196, 132, 13) + flower(52, 214, 9, GOLD_LIGHT, 0.8);

  return `<rect width="${W}" height="${H}" fill="url(#night)"/>
<ellipse cx="250" cy="0" rx="230" ry="300" fill="url(#spot)"/><ellipse cx="650" cy="0" rx="230" ry="300" fill="url(#spot)"/>
<path d="${rays}" fill="url(#ray)"/>
${lights}
${half}<g transform="translate(${W} 0) scale(-1 1)">${half}</g>`;
}

export function cardSvg(
  d: CardData,
  modules: { size: number; get(r: number, c: number): number | boolean },
  text: DrawText,
  images: { logo?: string; photo?: string } = {},
): string {
  const { logo, photo } = CARD;

  // the ticket: ivory card with a notch on each side and a tear line
  const t = { x: 118, y: 912, w: 664, h: 570, r: 30, notch: 1000 };
  const right = t.x + t.w;
  const bottom = t.y + t.h;
  const ticket =
    `M${t.x + t.r} ${t.y}H${right - t.r}Q${right} ${t.y} ${right} ${t.y + t.r}V${t.notch - 22}A22 22 0 0 0 ${right} ${t.notch + 22}` +
    `V${bottom - t.r}Q${right} ${bottom} ${right - t.r} ${bottom}H${t.x + t.r}Q${t.x} ${bottom} ${t.x} ${bottom - t.r}` +
    `V${t.notch + 22}A22 22 0 0 0 ${t.x} ${t.notch - 22}V${t.y + t.r}Q${t.x} ${t.y} ${t.x + t.r} ${t.y}Z`;

  // the QR stays plain dark squares on white: it has to scan first time at the gate
  const box = 380;
  const bx = (W - box) / 2;
  const by = 1020;
  const cell = Math.floor((box - 28) / modules.size);
  const off = (box - cell * modules.size) / 2;
  let qr = '';
  for (let r = 0; r < modules.size; r++) {
    for (let c = 0; c < modules.size; c++) {
      if (modules.get(r, c)) qr += `M${bx + off + c * cell} ${by + off + r * cell}h${cell}v${cell}h-${cell}z`;
    }
  }
  const brackets = [[bx - 18, by - 6, 1, 1], [bx + box + 18, by - 6, -1, 1], [bx - 18, by + box + 6, 1, -1], [bx + box + 18, by + box + 6, -1, -1]]
    .map(([x, y, sx, sy]) => `<path d="M${x} ${y + sy * 52}V${y}H${x + sx * 52}" fill="none" stroke="#b8892a" stroke-width="5" stroke-linecap="round"/>`)
    .join('');

  const garland = (y: number, lift: number, opacity: number) => dots(`M30 ${y}C180 ${y - lift} 310 ${y + lift} ${CX} ${y}S720 ${y - lift} 870 ${y}`, 3.2, opacity);
  const flourish = (y: number, gap: number, reach: number) =>
    [-1, 1]
      .map((s) => `<path d="M${CX + s * gap} ${y}H${CX + s * reach}" stroke="url(#fade${s > 0 ? 'R' : 'L'})" stroke-width="2.5"/>` + diamond(CX + s * gap, y, 6) + diamond(CX + s * (gap + 15), y, 3.5))
      .join('');

  const admit = `ADMIT  ${d.adults} ${d.adults === 1 ? 'ADULT' : 'ADULTS'}${d.kids ? `  ·  ${d.kids} ${d.kids === 1 ? 'KID' : 'KIDS'}` : ''}`;
  const hasPhoto = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(images.photo ?? '');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<radialGradient id="night" gradientUnits="userSpaceOnUse" cx="${CX}" cy="520" r="1060"><stop offset="0" stop-color="#8a1a30"/><stop offset="0.45" stop-color="#5c0d1e"/><stop offset="1" stop-color="#1f0308"/></radialGradient>
<radialGradient id="spot"><stop offset="0" stop-color="#ff8a6c" stop-opacity="0.6"/><stop offset="0.5" stop-color="#e8485a" stop-opacity="0.2"/><stop offset="1" stop-color="#e8485a" stop-opacity="0"/></radialGradient>
<radialGradient id="light"><stop offset="0" stop-color="#ffe9c2" stop-opacity="0.95"/><stop offset="0.35" stop-color="#ff9a6c" stop-opacity="0.55"/><stop offset="1" stop-color="#ff9a6c" stop-opacity="0"/></radialGradient>
<radialGradient id="ray" gradientUnits="userSpaceOnUse" cx="${CX}" cy="490" r="430"><stop offset="0.3" stop-color="${GOLD_LIGHT}" stop-opacity="0.22"/><stop offset="1" stop-color="${GOLD_LIGHT}" stop-opacity="0"/></radialGradient>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a9791f"/><stop offset="0.3" stop-color="#fdeea6"/><stop offset="0.55" stop-color="#d4af37"/><stop offset="0.78" stop-color="#fbe58f"/><stop offset="1" stop-color="#9a7b1a"/></linearGradient>
<linearGradient id="fadeL" gradientUnits="userSpaceOnUse" x1="70" y1="0" x2="${CX}" y2="0"><stop offset="0" stop-color="${GOLD}" stop-opacity="0"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
<linearGradient id="fadeR" gradientUnits="userSpaceOnUse" x1="${CX}" y1="0" x2="830" y2="0"><stop offset="0" stop-color="${GOLD}"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></linearGradient>
<clipPath id="window"><path d="${photo.clip}"/></clipPath>
</defs>
${background()}
${garland(1494, 12, 0.55)}
<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="26" fill="none" stroke="url(#gold)" stroke-width="4"/>
<rect x="30" y="30" width="${W - 60}" height="${H - 60}" rx="17" fill="none" stroke="${GOLD}" stroke-opacity="0.45" stroke-width="1.5"/>
${images.logo ? `<image href="${images.logo}" x="${logo.x}" y="${logo.y}" width="${logo.w}" height="${logo.h}"/>` : ''}
${text('A gathering of hearts. An evening to remember.', 248, 25, CREAM, 700, 0.5)}
<path d="${arch(0)}" fill="#7a1a2c"/>
${hasPhoto ? `<image href="${images.photo}" x="${photo.x}" y="${photo.y}" width="${photo.w}" height="${photo.h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#window)"/>` : flower(CX, 500, 70, GOLD, 0.7)}
<path d="${arch(5)}" fill="none" stroke="url(#gold)" stroke-width="10"/>
<path d="${arch(18)}" fill="none" stroke="${GOLD}" stroke-width="1.8"/>
${dots(arch(29), 4.6, 0.9)}
${flower(CX, 244 + 22, 15)}
${[-1, 1].map((s) => flower(CX + s * 220, 668, 24) + flower(CX + s * 258, 668, 11, GOLD_LIGHT, 0.75) + diamond(CX + s * 284, 668, 5)).join('')}
<path d="M${CX - 205} 697H${CX + 205}" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>
${text(d.name, 762, 60, CREAM, 800)}
${text(d.chapter.toUpperCase(), 801, 25, GOLD_LIGHT, 700, 6)}
${flourish(824, 20, 300)}${flower(CX, 824, 11)}
${text('SUNDAY, 3 JANUARY 2027  ·  1 PM ONWARDS', 862, 27, GOLD_LIGHT, 800, 1)}
${text('Sampada Festivity, Surat', 894, 25, CREAM, 700, 1)}
<path d="${ticket}" fill="#140104" fill-opacity="0.35" transform="translate(0 10)"/>
<path d="${ticket}" fill="${IVORY}" stroke="url(#gold)" stroke-width="5"/>
${text(admit, 975, 31, WINE, 800, 2)}
<path d="M${t.x + 40} ${t.notch}H${right - 40}" stroke="#b8892a" stroke-width="2.5" stroke-dasharray="9 9"/>
<rect x="${bx}" y="${by}" width="${box}" height="${box}" rx="18" fill="#ffffff"/>
<path d="${qr}" fill="#2a0610"/>
${brackets}
${text(d.code, 1444, 34, WINE, 800, 5)}
${text('SHOW THIS QR AT THE ENTRY GATE', 1470, 18, '#8a6416', 700, 4)}
</svg>`;
}
