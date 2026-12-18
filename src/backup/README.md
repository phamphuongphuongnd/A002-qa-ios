# src/backup — S-14 Backup & restore (F-19, product.md §3.11; from A010 src/backup)

**File format 2** (2026-12-09; format 1 = one zip held whole in memory, OOM restoring 130 MB, dev builds only — refused
as `corrupt`). Streamed: never more than a few MiB in memory, whatever the size.

- `format.ts` — 64-byte header (magic `HNTBAK`, version 2, KDF id 0 = no password / 1 = PBKDF2-SHA256, cost, salt, base
  nonce, key check, header checksum) + frame protection: without a password each frame carries a SHA-256 check, with a
  password each frame is AES-256-GCM sealed (nonce = base nonce XOR frame index; AAD = header ‖ index ‖ type).
  Errors: `not_backup` · `newer_version` · `corrupt` · `wrong_password` · `password_needed` · `no_space`.
  `BACKUP_KDF.iterations` is written into each file — TODO(A13) time it on the release build.
- `stream.ts` — frames ≤ 1 MiB: MANIFEST (app `hennatrace`, schema = drizzle migrations count, files + sizes, data size) →
  DATA (data.json = the rows, repos/data `dumpJson`) → FILE pieces, file after file → END (frame count). The reader
  checks each frame (check / tag, index, expected type, size limits, nothing missing, extra or cut off) as it arrives.
- `kdf.ts`, `codec.ts` — from A010: PBKDF2 / AES-GCM / SHA-256 in native `modules/hennatrace-crypto` once it reproduces
  fixed answers, else JS (@noble). (The codec's DEFLATE / CRC functions are unused since format 2.)
- `service.ts` — `buildBackup` (streams into a cache file; password optional; "Include videos" off leaves videos, their
  thumbs and their result rows out), `estimateBackup` (S-14 "About 152 MB"), `inspectBackup` (64 bytes: needs a
  password?), `openBackup` (reads + checks the whole file, files streamed into `restore-staging/`; phone data
  untouched), `restoreBackup` (old folders moved aside → staged moved in → rows in one transaction → old folders deleted;
  any failure puts the old folders back), `discardOpened`. Phone-only settings kept: onboarded, tips seen, last backup,
  sample flag.
- expo-file-system 58: `File.write / move / copy`, `Directory.move / copy`, `FileHandle.readBytes / writeBytes` are
  **Promises** — always awaited (2026-12-09 data-loss fix; `asyncWrites.test.ts`; lint `no-floating-promises`).
- `lastBackup.ts` — "Last backup" clamped to now when the clock went back (A010 B-02).
- `actions.ts` — S-14 buttons (`backUpToFolder` = build in cache then copy into the picked folder piece by piece, never
  replacing a file there: "… (2)", `folderName.ts`, `folderWrite.test.ts`,
  `backUpAndShare` + `confirmShared`, `pickRestoreFile`, `open`, `cancelRestore`, `restore`); `index.ts` binds them to the
  phone (`backupActions`, `useBackupStatus`, `backupEstimate`). `native.ts` — FileHandle streams, picker, share.
- Memory: `large.perf.test.ts` (`PERF=1`) backs up and restores 515 MB of real files (500 results + 10 × 30 MB videos).
- No automatic weekly backup in 1.0 (no stored folder, no background task).
- TODO(A13): measure PSS during a 500 MB backup / restore on the phone; check the SAF write into a Drive folder.
- `recovery.ts` — the app killed mid-restore: "Replace" first writes `restore-journal.json` (folders that existed / are
  staged + a random token) and puts the token into settings (`restoreId`) in the SAME transaction as the rows. At the
  next start `recoverInterruptedRestore` finishes the swap when the token is in the database, else puts the old folders
  back; staging alone (killed while opening) is removed. Idempotent; `crashRecovery.test.ts` kills at every operation
  (and kills the recovery too). Call it at start: `runStartupRecovery()` (src/services/app.ts) after `ensureMigrated()`;
  `runStartupHousekeeping()` runs it again before the orphan clean-up.
