/**
 * S-12 "Save to Photos" (product.md §6): write-only access asked at the first tap (iOS add-only; Android ≤ 9 storage;
 * Android 10+ needs nothing). Refused → toast "Can't save to Photos — allow it in Settings" + Settings button; the
 * result stays in the app either way. The flow is pure over `PhotosPort` (Jest); ./photosNative.ts binds it.
 */
export interface PhotosPort {
  /** Asks only when not decided yet. `granted` false + `canAskAgain` false = refused for good (Settings only). */
  request(): Promise<{ granted: boolean; canAskAgain: boolean }>;
  save(fileUri: string): Promise<void>;
}

export type SaveToPhotosOutcome = 'saved' | 'denied' | 'failed';

export async function saveToPhotosWith(port: PhotosPort, fileUri: string): Promise<SaveToPhotosOutcome> {
  let perm: { granted: boolean };
  try {
    perm = await port.request();
  } catch {
    perm = { granted: false };
  }
  if (!perm.granted) return 'denied';
  try {
    await port.save(fileUri);
    return 'saved';
  } catch (e) {
    // iOS reports a refusal made in Settings after the prompt as an error from save().
    return /permission|denied|authori[sz]/i.test(String((e as Error)?.message ?? e)) ? 'denied' : 'failed';
  }
}
