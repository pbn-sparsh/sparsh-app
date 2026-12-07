// The invitation pass, shared by the guest form (canvas) and the WhatsApp function (SVG renderer).
// Pure string building. `text` draws one centred line; `images` are optional data URLs
// (the browser paints the images itself, see src/pass.ts).
// Kept light on purpose: flat colours and vector ornaments, no photo background, so the PNG stays small.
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

export const CARD = {
  W: 900,
  H: 1480,
  logo: { x: 190, y: 54, w: 520, h: 237 },
  photo: { cx: 450, cy: 512, r: 112 },
};

const GOLD = '#d4af37';
const GOLD_LIGHT = '#f2dc8a';
const CREAM = '#fbf7ef';

const diamond = (x: number, y: number, r: number, fill = GOLD) => `<path d="M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z" fill="${fill}"/>`;

export function cardSvg(
  d: CardData,
  modules: { size: number; get(r: number, c: number): number | boolean },
  text: DrawText,
  images: { logo?: string; photo?: string } = {},
): string {
  const { W, H, logo, photo } = CARD;

  const box = 468;
  const bx = (W - box) / 2;
  const by = 856;
  const cell = Math.floor((box - 56) / modules.size);
  const off = (box - cell * modules.size) / 2;
  let qr = '';
  for (let r = 0; r < modules.size; r++) {
    for (let c = 0; c < modules.size; c++) {
      if (modules.get(r, c)) qr += `M${bx + off + c * cell} ${by + off + r * cell}h${cell}v${cell}h-${cell}z`;
    }
  }

  const corners = [[22, 22], [W - 22, 22], [22, H - 22], [W - 22, H - 22]]
    .map(([x, y]) => diamond(x, y, 17) + diamond(x, y, 7, '#4a0a19'))
    .join('');
  const divider = (y: number, gap: number) =>
    [-1, 1]
      .map((s) => `<path d="M${450 + s * gap} ${y}H${450 + s * 330}" stroke="url(#fade${s > 0 ? 'R' : 'L'})" stroke-width="2"/>` + diamond(450 + s * gap, y, 7))
      .join('');

  // dotted garlands and sparkles, echoing the event background
  const garland = (y: number, lift: number) =>
    `<path d="M40 ${y}C190 ${y - lift} 310 ${y + lift} 450 ${y}S710 ${y - lift} 860 ${y}" fill="none" stroke="${GOLD}" stroke-opacity="0.5" stroke-width="4" stroke-linecap="round" stroke-dasharray="0.1 13"/>`;
  const sparkles = [[92, 150, 4], [140, 330, 3], [110, 560, 5], [170, 700, 3], [96, 980, 4], [132, 1190, 3], [808, 130, 5], [812, 262, 3], [800, 500, 4], [735, 660, 3], [806, 920, 5], [770, 1160, 3]]
    .map(([x, y, r]) => diamond(x, y, r * 1.6, '#e8c547'))
    .join('');

  const pill = `${d.adults} ${d.adults === 1 ? 'Adult' : 'Adults'}  ·  ${d.kids} ${d.kids === 1 ? 'Kid' : 'Kids'}`;
  const hasPhoto = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(images.photo ?? '');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b8892a"/><stop offset="0.35" stop-color="#f7e49a"/><stop offset="0.65" stop-color="#d4af37"/><stop offset="1" stop-color="#9a7b1a"/></linearGradient>
<linearGradient id="fadeL" gradientUnits="userSpaceOnUse" x1="120" y1="0" x2="450" y2="0"><stop offset="0" stop-color="${GOLD}" stop-opacity="0"/><stop offset="1" stop-color="${GOLD}"/></linearGradient>
<linearGradient id="fadeR" gradientUnits="userSpaceOnUse" x1="450" y1="0" x2="780" y2="0"><stop offset="0" stop-color="${GOLD}"/><stop offset="1" stop-color="${GOLD}" stop-opacity="0"/></linearGradient>
<clipPath id="round"><circle cx="${photo.cx}" cy="${photo.cy}" r="${photo.r}"/></clipPath>
</defs>
<rect width="${W}" height="${H}" fill="#560d1b"/>
<rect x="36" y="36" width="${W - 72}" height="${H - 72}" fill="#610f1f"/>
${sparkles}
${garland(80, 28)}
${garland(1338, 22)}
<rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="8" fill="none" stroke="url(#gold)" stroke-width="4"/>
<rect x="36" y="36" width="${W - 72}" height="${H - 72}" rx="4" fill="none" stroke="${GOLD}" stroke-opacity="0.55" stroke-width="1.5"/>
${corners}
${images.logo ? `<image href="${images.logo}" x="${logo.x}" y="${logo.y}" width="${logo.w}" height="${logo.h}"/>` : ''}
${text('A gathering of hearts. An evening to remember.', 322, 26, CREAM, 700, 0.5)}
${divider(361, 168)}
${text('3 JANUARY 2027', 372, 29, GOLD_LIGHT, 800, 3)}
<circle cx="${photo.cx}" cy="${photo.cy}" r="${photo.r + 30}" fill="#7a1a2c"/>
${hasPhoto ? `<image href="${images.photo}" x="${photo.cx - photo.r}" y="${photo.cy - photo.r}" width="${photo.r * 2}" height="${photo.r * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#round)"/>` : ''}
<circle cx="${photo.cx}" cy="${photo.cy}" r="${photo.r + 4}" fill="none" stroke="url(#gold)" stroke-width="9"/>
<circle cx="${photo.cx}" cy="${photo.cy}" r="${photo.r + 19}" fill="none" stroke="${GOLD}" stroke-opacity="0.7" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round"/>
${text(d.name, 710, 58, CREAM, 800)}
${text(d.chapter, 756, 31, GOLD_LIGHT, 700, 1)}
<rect x="270" y="780" width="360" height="54" rx="27" fill="#3d0914" stroke="${GOLD}" stroke-width="2"/>
${text(pill, 817, 28, CREAM, 700)}
<rect x="${bx - 14}" y="${by - 14}" width="${box + 28}" height="${box + 28}" rx="38" fill="none" stroke="url(#gold)" stroke-width="6"/>
<rect x="${bx}" y="${by}" width="${box}" height="${box}" rx="28" fill="#ffffff"/>
<path d="${qr}" fill="#1a0a2e"/>
<rect x="190" y="1350" width="520" height="96" rx="22" fill="#3d0914"/>
${text(d.code, 1394, 36, CREAM, 700, 5)}
${text('SHOW THIS QR AT THE ENTRY GATE', 1429, 20, GOLD_LIGHT, 700, 4)}
</svg>`;
}
