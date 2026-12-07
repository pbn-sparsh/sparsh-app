// Minimal ZIP writer. Files are stored as they are: JPEG photos do not compress further.
const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data: Uint8Array) {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Little-endian record: pairs of [value, size in bytes]. */
function record(...fields: [number, 2 | 4][]) {
  const out = new DataView(new ArrayBuffer(fields.reduce((n, f) => n + f[1], 0)));
  let at = 0;
  for (const [value, size] of fields) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(out.buffer);
}

export async function makeZip(files: { name: string; blob: Blob }[]): Promise<Blob> {
  const body: BlobPart[] = [];
  const index: BlobPart[] = [];
  let offset = 0;
  let indexSize = 0;
  const date = ((new Date().getFullYear() - 1980) << 9) | ((new Date().getMonth() + 1) << 5) | new Date().getDate();
  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const data = new Uint8Array(await f.blob.arrayBuffer());
    const crc = crc32(data);
    // shared by both headers: version, flag 0x0800 (UTF-8 names), method 0, time, date, crc, sizes, name length, extra length
    const common: [number, 2 | 4][] = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [date, 2], [crc, 4], [data.length, 4], [data.length, 4], [name.length, 2], [0, 2]];
    const local = record([0x04034b50, 4], ...common);
    body.push(local, name, data);
    const central = record([0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]);
    index.push(central, name);
    offset += local.length + name.length + data.length;
    indexSize += central.length + name.length;
  }
  const end = record([0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [indexSize, 4], [offset, 4], [0, 2]);
  return new Blob([...body, ...index, end], { type: 'application/zip' });
}
