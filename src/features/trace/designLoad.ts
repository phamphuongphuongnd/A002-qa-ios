/**
 * Loading an imported design's image for S-05 / S-06. A file that is gone, or a load that never settles, counts as a
 * failure ("Couldn't open this design"): on Android, Skia's Data.fromURI never settled for a deleted file, which left
 * Trace / Lightbox on "loading" for good — a bare camera / blank page (emulator 10/12). Pure; tested in
 * __tests__/designLoad.test.ts.
 */

/** Far above a real decode (A13: well under 1 s for a 2,048 px line-art PNG). */
export const DESIGN_LOAD_TIMEOUT_MS = 10_000;

export function loadDesignImage<T>(
  path: string,
  ports: { exists: (path: string) => boolean; load: (path: string) => Promise<T>; timeoutMs?: number },
): Promise<T> {
  let present: boolean;
  try {
    present = ports.exists(path);
  } catch {
    present = false;
  }
  if (!present) return Promise.reject(new Error('design file missing'));
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('design load timed out')), ports.timeoutMs ?? DESIGN_LOAD_TIMEOUT_MS);
    ports.load(path).then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(timer);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}
