import QRCode from 'qrcode';
import type { Registration } from './types';
import { CHAPTERS } from './chapters';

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

// Draws the pass card to a PNG and triggers a download.
export async function downloadPass(reg: Registration) {
  const W = 800;
  const H = 1100;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#5c0e18');
  bg.addColorStop(1, '#1a0a2e');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = '#d4af37';
  g.lineWidth = 4;
  g.strokeRect(24, 24, W - 48, H - 48);

  g.textAlign = 'center';
  g.fillStyle = '#e8c547';
  g.font = '700 54px Georgia, serif';
  g.fillText('Sparsh 2027', W / 2, 120);
  g.fillStyle = '#faf6ef';
  g.font = '24px sans-serif';
  g.fillText('3 January 2027', W / 2, 160);

  let y = 200;
  if (reg.photo) {
    const p = await load(reg.photo);
    g.save();
    g.beginPath();
    g.arc(W / 2, y + 80, 80, 0, Math.PI * 2);
    g.clip();
    const s = Math.max(160 / p.width, 160 / p.height);
    g.drawImage(p, W / 2 - (p.width * s) / 2, y + 80 - (p.height * s) / 2, p.width * s, p.height * s);
    g.restore();
    y += 190;
  }
  g.fillStyle = '#ffffff';
  g.font = '700 40px sans-serif';
  g.fillText(reg.fullName, W / 2, y + 30);
  const chapter = CHAPTERS.find((x) => x.id === reg.chapterId);
  g.font = '26px sans-serif';
  g.fillStyle = '#f0d978';
  g.fillText(chapter ? chapter.name : '', W / 2, y + 72);
  g.fillStyle = '#faf6ef';
  g.fillText(`Adults ${reg.adults} · Kids ${reg.kids}`, W / 2, y + 110);

  const qr = await load(await qrDataUrl(reg.code, 420));
  g.fillStyle = '#ffffff';
  g.fillRect(W / 2 - 235, y + 140, 470, 470);
  g.drawImage(qr, W / 2 - 210, y + 165, 420, 420);
  g.fillStyle = '#ffffff';
  g.font = '700 34px monospace';
  g.fillText(reg.code, W / 2, y + 665);

  const a = document.createElement('a');
  a.download = `sparsh-2027-${reg.code}.png`;
  a.href = c.toDataURL('image/png');
  a.click();
}
