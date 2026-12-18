/** Phone side of ./photos.ts (Jest never loads it): expo-media-library legacy API, write-only. */
import * as MediaLibrary from 'expo-media-library/legacy';
import { Linking } from 'react-native';

import { saveToPhotosWith, type PhotosPort } from './photos';

const port: PhotosPort = {
  async request() {
    const now = await MediaLibrary.getPermissionsAsync(true);
    if (now.granted || !now.canAskAgain) return now;
    return MediaLibrary.requestPermissionsAsync(true);
  },
  save: (uri) => MediaLibrary.saveToLibraryAsync(uri),
};

export const saveToPhotos = (fileUri: string) => saveToPhotosWith(port, fileUri);

export const openAppSettings = () => void Linking.openSettings().catch(() => undefined);

/** S-13 "Auto-save to Photos" switched on: ask now (write-only) so a later save never stops on a prompt. */
export async function requestPhotosAccess(): Promise<boolean> {
  try {
    const now = await MediaLibrary.getPermissionsAsync(true);
    if (now.granted) return true;
    if (!now.canAskAgain) return false;
    return (await MediaLibrary.requestPermissionsAsync(true)).granted;
  } catch {
    return false;
  }
}
