/**
 * Imported design image for S-05 / S-06: a deleted file or a load that never settles must end as a failure (the
 * screens then say "Couldn't open this design") — emulator 10/12: a deleted file left Lightbox blank for good.
 */
import { DESIGN_LOAD_TIMEOUT_MS, loadDesignImage } from '../designLoad';

describe('loadDesignImage', () => {
  it('loads a present file', async () => {
    await expect(loadDesignImage('designs/d1.png', { exists: () => true, load: async (p) => `img:${p}` })).resolves.toBe('img:designs/d1.png');
  });

  it('a deleted file fails at once, without trying to load it', async () => {
    const load = jest.fn(async () => 'img');
    await expect(loadDesignImage('designs/gone.png', { exists: () => false, load })).rejects.toThrow('missing');
    expect(load).not.toHaveBeenCalled();
  });

  it('an existence check that throws counts as missing', async () => {
    await expect(
      loadDesignImage('x', {
        exists: () => {
          throw new Error('io');
        },
        load: async () => 'img',
      }),
    ).rejects.toThrow('missing');
  });

  it('a damaged file (decode error) fails', async () => {
    await expect(
      loadDesignImage('designs/bad.png', {
        exists: () => true,
        load: () => Promise.reject(new Error('unreadable image')),
      }),
    ).rejects.toThrow('unreadable image');
  });

  it('a load that never settles fails after the time limit', async () => {
    jest.useFakeTimers();
    try {
      const p = loadDesignImage('designs/stuck.png', { exists: () => true, load: () => new Promise<string>(() => {}) });
      const caught = p.catch((e: Error) => e.message);
      jest.advanceTimersByTime(DESIGN_LOAD_TIMEOUT_MS + 1);
      await expect(caught).resolves.toContain('timed out');
    } finally {
      jest.useRealTimers();
    }
  });
});
