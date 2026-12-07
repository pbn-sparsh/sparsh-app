// Turns text into SVG paths using HarfBuzz, so Gujarati vowel signs and conjuncts are placed correctly
// (the SVG renderer's own text shaping gets them wrong).
export interface Fonts {
  latin: ShapedFont;
  gujarati: ShapedFont;
}
export interface ShapedFont {
  font: any;
  upem: number;
}

export function makeFont(hb: any, data: Uint8Array): ShapedFont {
  const face = hb.createFace(hb.createBlob(data), 0);
  return { font: hb.createFont(face), upem: face.upem };
}

/** Centred line of text at baseline y. Shrinks to fit maxWidth. */
export function textPath(hb: any, fonts: Fonts, body: string, cx: number, y: number, size: number, fill: string, maxWidth = 800, spacing = 0): string {
  // Gujarati words use the Gujarati font; everything else (Latin, digits, spaces, punctuation) the Latin one.
  const runs = body.match(/[઀-૿‌‍]+|[^઀-૿‌‍]+/g) ?? [];
  const glyphs: { d: string; x: number; y: number; scale: number }[] = [];
  let width = 0;
  for (const run of runs) {
    const f = /[઀-૿]/.test(run) ? fonts.gujarati : fonts.latin;
    const buf = hb.createBuffer();
    buf.addText(run);
    buf.guessSegmentProperties();
    hb.shape(f.font, buf);
    const scale = size / f.upem;
    for (const g of buf.json()) {
      glyphs.push({ d: f.font.glyphToPath(g.g), x: width + g.dx * scale, y: -g.dy * scale, scale });
      width += g.ax * scale + spacing;
    }
    buf.destroy();
  }
  const fit = Math.min(1, maxWidth / Math.max(1, width));
  const paths = glyphs.map((g) => `<path transform="translate(${g.x.toFixed(2)} ${g.y.toFixed(2)}) scale(${g.scale} ${-g.scale})" d="${g.d}"/>`).join('');
  return `<g fill="${fill}" transform="translate(${cx - (width * fit) / 2} ${y}) scale(${fit})">${paths}</g>`;
}
