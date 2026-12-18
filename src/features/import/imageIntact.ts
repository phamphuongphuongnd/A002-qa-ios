/**
 * Is a picked image file whole? (B4-21) Android's decoder takes a cut-off JPEG without an error and fills the missing
 * rows (half the photo black), so a truncated file went on to Crop, lines and Save. This walks the file's structure —
 * no decoding — and says whether it ends where its format says it ends:
 * - JPEG: segment by segment, through the compressed data of every scan, up to the EOI marker. Bytes after EOI
 *   (a Samsung trailer, the video of a motion photo) do not matter; a file that runs out before EOI is cut off.
 * - PNG: chunk by chunk up to IEND.
 * Any other format (HEIC, WebP…) is left to the decoder: `true`.
 * Reads in 1 MB pieces (a 25 MB photo never sits in memory whole); pure, so Jest runs it on byte arrays.
 */

export interface ByteSource {
  size: number;
  /** Up to `length` bytes from `offset` (fewer at the end of the file). */
  read(offset: number, length: number): Promise<Uint8Array>;
}

const CHUNK = 1 << 20;

/** After an 0xFF inside compressed data: 0x00 (stuffed byte) and RST0–7 stay inside it; anything else is a marker. */
const endsData = (b: number) => b !== 0x00 && (b < 0xd0 || b > 0xd7);

/** Offset of the next marker's 0xFF at or after `pos`, or null when the file ends first. */
async function nextMarker(src: ByteSource, pos: number, chunk: number): Promise<number | null> {
  let carryFF = false; // the previous piece ended on 0xFF
  while (pos < src.size) {
    const buf = await src.read(pos, chunk);
    if (!buf.length) return null;
    let from = 0;
    if (carryFF) {
      if (endsData(buf[0]!)) return pos - 1;
      carryFF = false;
      from = 1;
    }
    let i = buf.indexOf(0xff, from);
    while (i !== -1) {
      if (i + 1 >= buf.length) {
        carryFF = true;
        break;
      }
      if (endsData(buf[i + 1]!)) return pos + i;
      i = buf.indexOf(0xff, i + 2);
    }
    pos += buf.length;
  }
  return null;
}

async function jpegComplete(src: ByteSource, chunk: number): Promise<boolean> {
  let pos = 2; // after SOI
  for (let guard = 0; guard < 1_000_000; guard++) {
    const head = await src.read(pos, 4);
    if (head.length < 2) return false;
    if (head[0] !== 0xff) {
      // stray bytes between segments (the decoder skips them too): on to the next marker
      const next = await nextMarker(src, pos, chunk);
      if (next == null) return false;
      pos = next;
      continue;
    }
    const m = head[1]!;
    if (m === 0xff) {
      pos += 1; // fill byte before a marker
      continue;
    }
    if (m === 0xd9) return true; // EOI
    if (m === 0x01 || m === 0xd8 || (m >= 0xd0 && m <= 0xd7)) {
      pos += 2; // markers without a length
      continue;
    }
    if (head.length < 4) return false;
    const len = (head[2]! << 8) | head[3]!;
    const end = pos + 2 + len;
    if (len < 2 || end > src.size) return false;
    pos = end;
    if (m === 0xda) {
      // SOS: the compressed data runs to the next marker
      const next = await nextMarker(src, pos, chunk);
      if (next == null) return false;
      pos = next;
    }
  }
  return false;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function pngComplete(src: ByteSource): Promise<boolean> {
  let pos = 8;
  for (let guard = 0; guard < 1_000_000; guard++) {
    const head = await src.read(pos, 8);
    if (head.length < 8) return false;
    const len = ((head[0]! << 24) >>> 0) + ((head[1]! << 16) | (head[2]! << 8) | head[3]!);
    const end = pos + 12 + len; // length, type, data, CRC
    if (end > src.size) return false;
    if (head[4] === 0x49 && head[5] === 0x45 && head[6] === 0x4e && head[7] === 0x44) return true; // IEND
    pos = end;
  }
  return false;
}

/** `chunk` only for tests (pieces of a few bytes exercise the boundaries). */
export async function imageFileComplete(src: ByteSource, chunk = CHUNK): Promise<boolean> {
  const head = await src.read(0, 8);
  if (head.length >= 2 && head[0] === 0xff && head[1] === 0xd8) return jpegComplete(src, chunk);
  if (head.length >= 8 && PNG_SIG.every((b, i) => head[i] === b)) return pngComplete(src);
  return true;
}
