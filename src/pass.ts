import QRCode from 'qrcode';
import type { Registration } from './types';
import { CHAPTERS } from './chapters';
import { CARD, cardSvg, type Weight } from '../supabase/functions/send-whatsapp/card';

export function qrDataUrl(code: string, width = 400): Promise<string> {
  return QRCode.toDataURL(code, { width, margin: 1, color: { dark: '#1a0a2e', light: '#ffffff' } });
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

const FAMILY = "'Plus Jakarta Sans Variable', 'Noto Sans Gujarati', sans-serif";

/** The invitation pass as a PNG data URL: same design as the WhatsApp image (card.ts). */
export async function passDataUrl(reg: Registration): Promise<string> {
  const lines: { body: string; y: number; size: number; fill: string; weight: Weight; spacing: number }[] = [];
  const chapter = CHAPTERS.find((c) => c.id === reg.chapterId)?.name ?? '';
  const qr = QRCode.create(reg.code, { errorCorrectionLevel: 'M' });
  // no images and no text inside the SVG: both are painted on the canvas, where web fonts work
  const svg = cardSvg(
    { code: reg.code, name: reg.fullName, chapter, adults: reg.adults, kids: reg.kids, photo: reg.photo },
    qr.modules,
    (body, y, size, fill, weight, spacing = 0) => {
      lines.push({ body, y, size, fill, weight, spacing });
      return '';
    },
  );
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const [logo, frame, photo] = await Promise.all([
    load('/images/pass-logo.png'),
    load(svgUrl),
    reg.photo ? load(reg.photo) : null,
    ...lines.map((l) => document.fonts.load(`${l.weight} ${l.size}px ${FAMILY}`, l.body).catch(() => [])),
  ] as const);
  URL.revokeObjectURL(svgUrl);

  const c = document.createElement('canvas');
  c.width = CARD.W;
  c.height = CARD.H;
  const g = c.getContext('2d')!;
  g.drawImage(frame, 0, 0);
  g.drawImage(logo, CARD.logo.x, CARD.logo.y, CARD.logo.w, CARD.logo.h);
  if (photo) {
    const { cx, cy, r } = CARD.photo;
    const s = Math.max((r * 2) / photo.width, (r * 2) / photo.height);
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();
    g.drawImage(photo, cx - (photo.width * s) / 2, cy - (photo.height * s) / 2, photo.width * s, photo.height * s);
    g.restore();
  }
  g.textAlign = 'center';
  for (const l of lines) {
    g.font = `${l.weight} ${l.size}px ${FAMILY}`;
    g.letterSpacing = l.spacing + 'px';
    g.fillStyle = l.fill;
    g.fillText(l.body, CARD.W / 2, l.y, 760);
  }
  return c.toDataURL('image/png');
}

export async function downloadPass(reg: Registration) {
  const a = document.createElement('a');
  a.download = `sparsh-2027-${reg.code}.png`;
  a.href = await passDataUrl(reg);
  a.click();
}
