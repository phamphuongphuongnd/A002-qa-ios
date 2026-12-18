/**
 * From A003 B-10 / B-25: what the next start can tell about a recording the app was closed on — from file names and one
 * small note, nothing else.
 */
import { MIN_LEFT_FRAMES, orderedFrames, parseNote, videoNotePath } from '../leftover';

jest.mock('expo-file-system', () => ({ Directory: class {}, File: class {}, Paths: {} }));
jest.mock('../folders', () => ({ framesRoot: () => null, newSessionDir: () => null, outputDir: () => null, plain: (u: string) => u }));

describe('orderedFrames', () => {
  const names = (n: number) => Array.from({ length: n }, (_, i) => `f-${String(i).padStart(6, '0')}.jpg`);

  it('in the order they were filmed, whatever order the folder lists them in', () => {
    const shuffled = [...names(6)].reverse();
    expect(orderedFrames('/d/s1/', shuffled)).toEqual(names(6).slice(0, 5).map((n) => `/d/s1/${n}`));
  });

  it('the last frame may be cut off while it was written: it is left out', () => {
    expect(orderedFrames('/d/s1', names(3))).toHaveLength(2);
    expect(orderedFrames('/d/s1', names(1))).toEqual([]);
  });

  it('other files (session.json, a .part, a thumbnail) are not frames', () => {
    expect(orderedFrames('/d/s1', ['session.json', '.x.part', 'thumb.jpg', ...names(2)])).toEqual(['/d/s1/f-000000.jpg']);
  });

  it('a few seconds of drawing are not worth a question', () => {
    expect(MIN_LEFT_FRAMES).toBeGreaterThanOrEqual(5);
  });
});

describe('the note', () => {
  it('keeps the design; anything else is no note', () => {
    expect(parseNote('{"v":1,"designRef":"catalog:palm-lotus-01"}')).toEqual({ v: 1, designRef: 'catalog:palm-lotus-01' });
    expect(parseNote('{"v":1}')).toEqual({ v: 1, designRef: null });
    expect(parseNote('{"v":2}')).toBeNull();
    expect(parseNote('not json')).toBeNull();
    expect(parseNote('')).toBeNull();
  });

  it('sits beside its video', () => {
    expect(videoNotePath('/files/timelapse-tmp/out/timelapse-1734.mp4')).toBe('/files/timelapse-tmp/out/timelapse-1734.json');
  });
});
