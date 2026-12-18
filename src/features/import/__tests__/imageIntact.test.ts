/**
 * B4-21: a cut-off JPEG (qa_truncated.jpg, ~1/3 of the file) was taken as a good picture — half black on Crop, wrong
 * lines, saved. imageFileComplete finds where the file should end and says whether it gets there.
 */
import * as fs from 'fs';
import * as path from 'path';

import { imageFileComplete, type ByteSource } from '../imageIntact';

function source(bytes: Uint8Array): ByteSource & { reads: number } {
  const s = {
    size: bytes.length,
    reads: 0,
    read: async (offset: number, length: number) => {
      s.reads++;
      return bytes.slice(offset, Math.min(bytes.length, offset + length));
    },
  };
  return s;
}

const jpeg = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures', 'small.jpg')));
const png = new Uint8Array(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'assets', 'images', 'icon.png')));
const cat = (...parts: (Uint8Array | number[])[]) => Uint8Array.from(parts.flatMap((p) => Array.from(p)));

describe('imageFileComplete (B4-21)', () => {
  it('a whole JPEG is complete — read in 1 MB pieces and in pieces of 1–7 bytes (every boundary)', async () => {
    expect(await imageFileComplete(source(jpeg))).toBe(true);
    for (const chunk of [1, 2, 3, 7]) expect(await imageFileComplete(source(jpeg), chunk)).toBe(true);
  });

  it('a JPEG cut anywhere — in the headers, in the compressed data, just before EOI — is not', async () => {
    for (const keep of [3, 100, 700, Math.floor(jpeg.length / 3), jpeg.length - 2, jpeg.length - 1]) {
      expect(await imageFileComplete(source(jpeg.slice(0, keep)))).toBe(false);
      expect(await imageFileComplete(source(jpeg.slice(0, keep)), 3)).toBe(false);
    }
  });

  it('bytes after EOI (Samsung trailer, motion-photo video) do not matter', async () => {
    const trailer = cat(jpeg, [0x00, 0xff, 0xd8, 0xff, 0x12], new Array(5000).fill(0xab), [0xff]);
    expect(await imageFileComplete(source(trailer))).toBe(true);
    expect(await imageFileComplete(source(trailer), 5)).toBe(true);
  });

  it('stuffed 0xFF00, restart markers and fill bytes stay inside the compressed data; progressive scans go on', async () => {
    const sof = [0xff, 0xc2, 0x00, 0x05, 1, 2, 3];
    const sos = [0xff, 0xda, 0x00, 0x04, 9, 9];
    const data = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0xd7, 0x78];
    const dht = [0xff, 0xff, 0xc4, 0x00, 0x03, 7]; // fill byte, then a table between two scans
    const file = cat([0xff, 0xd8], sof, sos, data, dht, sos, data, [0xff, 0xd9]);
    for (const chunk of [1, 2, 4, 1 << 20]) expect(await imageFileComplete(source(file), chunk)).toBe(true);
    // the second scan cut off: no EOI
    expect(await imageFileComplete(source(file.slice(0, file.length - 4)))).toBe(false);
    // a segment length running past the end of the file
    expect(await imageFileComplete(source(cat([0xff, 0xd8], [0xff, 0xe1, 0x40, 0x00, 1, 2])))).toBe(false);
  });

  it('a whole PNG is complete; one cut short is not', async () => {
    expect(await imageFileComplete(source(png))).toBe(true);
    for (const keep of [8, 20, Math.floor(png.length / 2), png.length - 1]) expect(await imageFileComplete(source(png.slice(0, keep)))).toBe(false);
  });

  it('other formats and non-images are left to the decoder', async () => {
    expect(await imageFileComplete(source(new TextEncoder().encode('this is not an image')))).toBe(true);
    expect(await imageFileComplete(source(cat([0, 0, 0, 0x18], new TextEncoder().encode('ftypheic'))))).toBe(true);
  });

  it('a big JPEG is read in 1 MB pieces, not byte by byte', async () => {
    const big = cat(jpeg.slice(0, jpeg.length - 2), new Array(3 << 20).fill(0x11), [0xff, 0xd9]);
    const s = source(big);
    expect(await imageFileComplete(s)).toBe(true);
    expect(s.reads).toBeLessThan(20);
  });

  // QA's files (TC-081) when this machine has them
  const shared = 'C:/A002-step4-shared/images';
  (fs.existsSync(shared) ? it : it.skip)('QA samples: qa_truncated.jpg is cut off, every other picture is whole', async () => {
    for (const f of fs.readdirSync(shared).filter((n) => /\.(jpe?g|png)$/i.test(n))) {
      const ok = await imageFileComplete(source(new Uint8Array(fs.readFileSync(path.join(shared, f)))));
      expect([f, ok]).toEqual([f, f !== 'qa_truncated.jpg']);
    }
  });
});
