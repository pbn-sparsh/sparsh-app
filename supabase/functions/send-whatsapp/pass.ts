// Builds the QR image used as the WhatsApp template's image header (maroon card, gold frame, white QR).
// Pure pixel drawing: no fonts or canvas needed on the server.
import QRCode from 'qrcode';
import { PNG } from 'pngjs';

const MAROON = [0x5c, 0x0e, 0x18];
const GOLD = [0xd4, 0xaf, 0x37];
const INK = [0x1a, 0x0a, 0x2e];
const WHITE = [0xff, 0xff, 0xff];

export function buildPassPng(code: string, size = 900): Uint8Array {
  const qr = QRCode.create(code, { errorCorrectionLevel: 'M' });
  const n: number = qr.modules.size;
  const quiet = 3;
  const cells = n + quiet * 2;
  const cell = Math.floor((size * 0.74) / cells);
  const box = cell * cells;
  const x0 = Math.floor((size - box) / 2);
  const y0 = Math.floor((size - box) / 2);

  const png = new PNG({ width: size, height: size });
  const put = (x: number, y: number, c: number[]) => {
    const i = (size * y + x) * 4;
    png.data[i] = c[0];
    png.data[i + 1] = c[1];
    png.data[i + 2] = c[2];
    png.data[i + 3] = 255;
  };
  const frame = 10;
  const inset = 26;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const onFrame =
        x >= inset && x < size - inset && y >= inset && y < size - inset &&
        !(x >= inset + frame && x < size - inset - frame && y >= inset + frame && y < size - inset - frame);
      put(x, y, onFrame ? GOLD : MAROON);
    }
  }
  for (let y = 0; y < box; y++) for (let x = 0; x < box; x++) put(x0 + x, y0 + y, WHITE);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c)) continue;
      for (let dy = 0; dy < cell; dy++) {
        for (let dx = 0; dx < cell; dx++) put(x0 + (c + quiet) * cell + dx, y0 + (r + quiet) * cell + dy, INK);
      }
    }
  }
  return new Uint8Array(PNG.sync.write(png));
}
