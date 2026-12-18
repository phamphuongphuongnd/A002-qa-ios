import { shareFileWith, type ShareDeps } from '../shareFile';

const deps = (over: Partial<ShareDeps> = {}): ShareDeps => ({
  isPad: false,
  isIos: false,
  nativeShare: jest.fn(async () => undefined),
  isAvailable: jest.fn(async () => true),
  expoShare: jest.fn(async () => undefined),
  ...over,
});
const OPTS = { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Share' };

describe('shareFileWith (iOS QA B3)', () => {
  it('iPad: the anchored native share sheet, never expo-sharing', async () => {
    const d = deps({ isPad: true });
    await expect(shareFileWith(d, 'file:///c/a.csv', OPTS)).resolves.toBe(true);
    expect(d.nativeShare).toHaveBeenCalledWith('file:///c/a.csv');
    expect(d.expoShare).not.toHaveBeenCalled();
  });

  it('iPhone / Android: expo-sharing with the same options as before', async () => {
    const d = deps();
    await expect(shareFileWith(d, 'file:///c/a.csv', OPTS)).resolves.toBe(true);
    expect(d.expoShare).toHaveBeenCalledWith('file:///c/a.csv', OPTS);
    expect(d.nativeShare).not.toHaveBeenCalled();
  });

  it('A003 iOS share sheet: a declared type makes iOS add its own extension ("….jpg.jpeg"), so no type is declared on iOS', async () => {
    const d = deps({ isIos: true });
    await shareFileWith(d, 'file:///c/r-1.jpg', { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Share' });
    expect(d.expoShare).toHaveBeenCalledWith('file:///c/r-1.jpg', { mimeType: undefined, UTI: undefined, dialogTitle: 'Share' });
  });

  it('Android keeps the type: the intent needs it', async () => {
    const d = deps({ isIos: false });
    await shareFileWith(d, 'file:///c/r-1.jpg', { mimeType: 'image/jpeg', dialogTitle: 'Share' });
    expect(d.expoShare).toHaveBeenCalledWith('file:///c/r-1.jpg', { mimeType: 'image/jpeg', dialogTitle: 'Share' });
  });

  it('iPad build without the native function falls back to expo-sharing', async () => {
    const d = deps({ isPad: true, nativeShare: undefined });
    await shareFileWith(d, 'file:///c/a.pdf', OPTS);
    expect(d.expoShare).toHaveBeenCalled();
  });

  it('sharing unavailable: false, nothing shown', async () => {
    const d = deps({ isAvailable: jest.fn(async () => false) });
    await expect(shareFileWith(d, 'file:///c/a.csv', OPTS)).resolves.toBe(false);
    expect(d.expoShare).not.toHaveBeenCalled();
  });

  it('a native failure reaches the caller (snackbar)', async () => {
    const d = deps({ isPad: true, nativeShare: jest.fn(async () => Promise.reject(new Error('no vc'))) });
    await expect(shareFileWith(d, 'file:///c/a.csv', OPTS)).rejects.toThrow('no vc');
  });
});
