// Builds the image used as the WhatsApp template's header.
// renderCard: the full pass (photo, name, chapter, counts, QR, code), drawn from SVG.
// buildPassPng: plain QR card, no fonts needed; used if the full pass cannot be rendered.
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { cardSvg, type CardData } from './card.ts';
import { LOGO } from './assets.ts';
import { makeFont, textPath, type Fonts } from './text.ts';

const WASM = 'https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm';
const HB_WASM = 'https://unpkg.com/harfbuzzjs@0.3.6/hb.wasm';
const JPEG_WASM = 'https://unpkg.com/@jsquash/jpeg@1.5.0/codec/enc/mozjpeg_enc.wasm';
// Plus Jakarta Sans is the font of the guest form; Noto covers Gujarati names.
const CDN = 'https://cdn.jsdelivr.net/gh/';
const JAKARTA = 'tokotype/PlusJakartaSans@master/fonts/ttf/PlusJakartaSans-';
const FONTS = [
  JAKARTA + 'Bold.ttf',
  JAKARTA + 'ExtraBold.ttf',
  'notofonts/notofonts.github.io@main/fonts/NotoSansGujarati/hinted/ttf/NotoSansGujarati-Bold.ttf',
];

async function get(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`asset ${r.status}: ${url}`);
  return new Uint8Array(await r.arrayBuffer());
}

// Downloaded once per warm function instance.
let assets: Promise<{ hb: any; fonts: Record<number, Fonts> }> | null = null;
function load() {
  assets ??= (async () => {
    const [resvgWasm, hbWasm, ...files] = await Promise.all([get(WASM), get(HB_WASM), ...FONTS.map((f) => get(CDN + f))]);
    await initWasm(resvgWasm);
    // loaded here so that any problem with it falls back to the plain QR instead of stopping the function
    const hbjs = (await import('harfbuzzjs/hbjs.js')).default;
    const hb = hbjs((await WebAssembly.instantiate(hbWasm)).instance);
    const [bold, extra, gujarati] = files.map((f) => makeFont(hb, f));
    return { hb, fonts: { 700: { latin: bold, gujarati }, 800: { latin: extra, gujarati } } };
  })();
  assets.catch(() => (assets = null)); // a failed download is retried next time
  return assets;
}

// JPEG makes the pass much lighter to download than PNG. Loaded separately: if it fails, the PNG is sent.
let jpeg: Promise<(image: unknown, options: { quality: number }) => Promise<ArrayBuffer>> | null = null;
function loadJpeg() {
  jpeg ??= (async () => {
    const mod = await import('@jsquash/jpeg/encode.js');
    await mod.init(await WebAssembly.compile(await get(JPEG_WASM)));
    return mod.default as any;
  })();
  jpeg.catch(() => (jpeg = null));
  return jpeg;
}

export interface Image {
  bytes: Uint8Array;
  type: 'image/jpeg' | 'image/png';
}

export async function renderCard(d: CardData): Promise<Image> {
  const { hb, fonts } = await load();
  const qr = QRCode.create(d.code, { errorCorrectionLevel: 'M' });
  const svg = cardSvg(
    d,
    qr.modules,
    (body, y, size, fill, weight, spacing) => textPath(hb, fonts[weight], body, 450, y, size, fill, 760, spacing),
    { logo: LOGO, photo: d.photo },
  );
  // 720px wide keeps the file small and the render well inside the function's CPU limit.
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: 720 } }).render();
  try {
    const encode = await loadJpeg();
    const pixels = { data: new Uint8ClampedArray(image.pixels), width: image.width, height: image.height };
    return { bytes: new Uint8Array(await encode(pixels, { quality: 82 })), type: 'image/jpeg' };
  } catch (e) {
    console.error('JPEG encoding failed, sending PNG:', e instanceof Error ? e.message : e);
    return { bytes: image.asPng(), type: 'image/png' };
  }
}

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
