/**
 * Release-only manifest overrides (android/app/src/release/AndroidManifest.xml has the highest merge priority).
 * Copied from A009-tallyshop (A008 B-104) for Henna Trace.
 *
 * Henna Trace is offline: no server, no account, no ads, no analytics, no crash reporting, no notifications (product.md §6).
 * Photos, videos and designs never leave the phone except through the system share sheet, "Save to Photos" and the
 * backup file the user writes to a folder they picked (Android SAF → the Drive app's provider uploads it; Henna Trace
 * itself needs no INTERNET).
 *
 * Debug / dev-client builds keep INTERNET (Metro) and SYSTEM_ALERT_WINDOW (dev menu), so the removals below happen in
 * the release manifest only. Permissions no build ever needs (microphone, photo library read, location…) are in
 * app.json `android.blockedPermissions`.
 *
 * Kept on purpose:
 * - CAMERA — S-05 Trace (react-native-vision-camera) and "Take a photo" (S-07, expo-image-picker). Declared not required
 *   as hardware (uses-feature below): Lightbox and "Choose from photos" work without a camera.
 * - WRITE_EXTERNAL_STORAGE maxSdkVersion 28 — "Save to Photos" (expo-media-library, writeOnly) and picker camera photos
 *   on Android 9 and older. On Android 10+ MediaStore needs no permission.
 * - VIBRATE (haptics) and WAKE_LOCK (media3-exoplayer, expo-video playback) come from libraries; both are normal
 *   permissions that need no Data safety / permission declaration.
 * Re-run `aapt2 dump permissions` on the store build before Play Data safety.
 */
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const REMOVE = [
  // Network: the app never goes online. Dev builds need it for Metro.
  'android.permission.INTERNET',
  'android.permission.ACCESS_WIFI_STATE',
  // expo-image (Glide) adds it only to watch connectivity for web-image retries; Henna Trace loads no web image (Step 6:
  // merged-manifest blame). Glide skips its connectivity monitor when the permission is absent.
  'android.permission.ACCESS_NETWORK_STATE',
  // Dev menu overlay.
  'android.permission.SYSTEM_ALERT_WINDOW',
  // No foreground service (B-104: Play asks a foreground-service type declaration on Android 14+).
  'android.permission.FOREGROUND_SERVICE',
  // Push (FCM), Play install referrer, advertising id — none used.
  'com.google.android.c2dm.permission.RECEIVE',
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
  'com.google.android.gms.permission.AD_ID',
];

const OPTIONAL_FEATURES = ['android.hardware.camera', 'android.hardware.camera.autofocus'];

const releaseManifest = () =>
  [
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android"',
    '    xmlns:tools="http://schemas.android.com/tools">',
    ...REMOVE.map((p) => `    <uses-permission android:name="${p}" tools:node="remove"/>`),
    '    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" tools:replace="android:maxSdkVersion"/>',
    ...OPTIONAL_FEATURES.map(
      (f) => `    <uses-feature android:name="${f}" android:required="false" tools:replace="android:required"/>`,
    ),
    '</manifest>',
    '',
  ].join('\n');

function withReleasePermissions(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const dir = path.join(cfg.modRequest.platformProjectRoot, 'app', 'src', 'release');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'AndroidManifest.xml'), releaseManifest());
      return cfg;
    },
  ]);
}

module.exports = withReleasePermissions;
module.exports.REMOVE = REMOVE;
module.exports.releaseManifest = releaseManifest;
