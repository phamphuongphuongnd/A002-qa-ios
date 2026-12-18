/* global describe, it, expect */
/* Release manifest: no network, overlay or push permissions; camera and the Android ≤ 9 photo write stay. */
const { REMOVE, releaseManifest } = require('../withReleasePermissions');

describe('withReleasePermissions', () => {
  it('removes network, overlay, foreground-service and push permissions from release', () => {
    for (const p of [
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.FOREGROUND_SERVICE',
      'com.google.android.c2dm.permission.RECEIVE',
      'com.google.android.gms.permission.AD_ID',
    ]) {
      expect(REMOVE).toContain(p);
      expect(releaseManifest()).toContain(`<uses-permission android:name="${p}" tools:node="remove"/>`);
    }
  });

  it('keeps the camera, declared optional as hardware', () => {
    expect(REMOVE).not.toContain('android.permission.CAMERA');
    expect(releaseManifest()).toContain('android:name="android.hardware.camera" android:required="false"');
  });

  it('storage write only up to Android 9 (Save to Photos)', () => {
    expect(releaseManifest()).toContain(
      '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" tools:replace="android:maxSdkVersion"/>',
    );
  });
});
