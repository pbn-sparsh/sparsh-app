import QRCode from 'qrcode';
import { isIos } from './install';
import type { PassData } from './types';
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

const FAMILY = "'Plus Jakarta Sans Variable', 'Anek Gujarati Variable', sans-serif";

/** The invitation pass as a JPEG data URL: same design as the WhatsApp image (card.ts). */
export async function passDataUrl(reg: PassData): Promise<string> {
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
    const box = CARD.photo;
    const s = Math.max(box.w / photo.width, box.h / photo.height);
    g.save();
    g.clip(new Path2D(box.clip));
    g.drawImage(photo, box.x + (box.w - photo.width * s) / 2, box.y + (box.h - photo.height * s) / 2, photo.width * s, photo.height * s);
    g.restore();
  }
  g.textAlign = 'center';
  for (const l of lines) {
    g.font = `${l.weight} ${l.size}px ${FAMILY}`;
    g.letterSpacing = l.spacing + 'px';
    g.fillStyle = l.fill;
    g.fillText(l.body, CARD.W / 2, l.y, 760);
  }
  return c.toDataURL('image/jpeg', 0.86);
}

/** The pass as a JPEG file, made once: the save button must not wait for it (Safari only opens the share sheet straight from a tap). */
export async function passBlob(reg: PassData): Promise<Blob> {
  return (await fetch(await passDataUrl(reg))).blob();
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Saves the pass on the phone. Call it straight from the tap.
 * iPhone and iPad: Safari does not save images from a download link well, so the share sheet
 * is opened (it has "Save Image"). Everywhere else: a normal download.
 */
export function savePassBlob(code: string, blob: Blob) {
  const file = new File([blob], `sparsh-2027-${code}.jpg`, { type: 'image/jpeg' });
  if (!isIos() || !navigator.canShare?.({ files: [file] })) return download(file.name, blob);
  navigator.share({ files: [file] }).catch((e: Error) => {
    if (e.name !== 'AbortError') download(file.name, blob); // AbortError: the sheet was closed on purpose
  });
}
