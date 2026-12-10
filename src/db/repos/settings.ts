/**
 * App settings (product.md §7 `settings`: key → JSON value). S-13 items, the Library filter, onboarding / tips seen,
 * drawing hand, last backup. Unknown keys are ignored, a value that fails to parse or is out of range reads as its
 * default — a setting can never break a screen.
 */
import { EMPTY_FILTER, normalizeFilter, normalizeSort, type LibraryFilter, type SortKey } from '@/domain/catalogQuery';
import { normalizeInterval, type TimelapseInterval } from '@/domain/timelapsePlan';
import type { LineColor } from '@/domain/types';

import { rawRows, rawRun } from '../raw';
import type { AppDb } from '../types';

export type DrawingHand = 'right' | 'left';
export type DefaultMode = 'hand' | 'paper';
export type DefaultLineColor = 'auto' | LineColor;

/** One-time hints (S-05 coach marks, On-hand safety card, S-06 first-time guide). "Show tips again" clears them. */
export const TIP_IDS = ['trace.gestures', 'trace.pin', 'trace.lock', 'trace.handSafety', 'lightbox.intro'] as const;
export type TipId = (typeof TIP_IDS)[number];

export interface AppSettings {
  /** S-01 seen (first open → Onboarding). */
  onboarded: boolean;
  seenTips: TipId[];
  /** S-13 Tracing. */
  defaultMode: DefaultMode;
  drawingHand: DrawingHand;
  defaultLineColor: DefaultLineColor;
  keepScreenOn: boolean;
  /** S-13 Photos & timelapse. */
  includeDesignInPhotos: boolean;
  includeDesignInTimelapse: boolean;
  timelapseIntervalMs: TimelapseInterval;
  autoSaveToPhotos: boolean;
  shutterSound: boolean;
  /** S-02 / S-03: kept when leaving the tab and across app starts (search text is not kept). */
  libraryFilter: LibraryFilter;
  librarySort: SortKey;
  /** S-14 "Include videos". */
  backupIncludeVideos: boolean;
  /** S-14 "Last backup" (local ISO time) and its size. */
  lastBackupAt: string | null;
  lastBackupBytes: number | null;
  /** __DEV__ sample data loaded. */
  sampleLoaded: boolean;
  /**
   * Token of the last restore, written in the same transaction as the restored rows: after a crash mid-restore,
   * the journal's token matching this one means the rows were committed (src/backup/recovery.ts).
   */
  restoreId: string | null;
}

export const DEFAULT_SETTINGS: Readonly<AppSettings> = Object.freeze({
  onboarded: false,
  seenTips: [],
  defaultMode: 'hand',
  drawingHand: 'right',
  defaultLineColor: 'auto',
  keepScreenOn: true,
  includeDesignInPhotos: false,
  includeDesignInTimelapse: false,
  timelapseIntervalMs: 1000,
  autoSaveToPhotos: false,
  shutterSound: true,
  libraryFilter: EMPTY_FILTER,
  librarySort: 'featured',
  backupIncludeVideos: true,
  lastBackupAt: null,
  lastBackupBytes: null,
  sampleLoaded: false,
  restoreId: null,
}) as AppSettings;

export type SettingKey = keyof AppSettings;

/** Settings tied to this phone: never written into a backup, and a restore keeps the phone's own. */
export const DEVICE_LOCAL_SETTINGS: readonly SettingKey[] = ['onboarded', 'seenTips', 'lastBackupAt', 'lastBackupBytes', 'sampleLoaded', 'restoreId'];

const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d);

const NORMALIZE: { [K in SettingKey]: (v: unknown) => AppSettings[K] } = {
  onboarded: (v) => bool(v, false),
  seenTips: (v) => (Array.isArray(v) ? TIP_IDS.filter((t) => v.includes(t)) : []),
  defaultMode: (v) => oneOf(v, ['hand', 'paper'] as const, 'hand'),
  drawingHand: (v) => oneOf(v, ['right', 'left'] as const, 'right'),
  defaultLineColor: (v) => oneOf(v, ['auto', 'black', 'white', 'henna', 'red'] as const, 'auto'),
  keepScreenOn: (v) => bool(v, true),
  includeDesignInPhotos: (v) => bool(v, false),
  includeDesignInTimelapse: (v) => bool(v, false),
  timelapseIntervalMs: (v) => normalizeInterval(v),
  autoSaveToPhotos: (v) => bool(v, false),
  shutterSound: (v) => bool(v, true),
  libraryFilter: (v) => normalizeFilter(v),
  librarySort: (v) => normalizeSort(v),
  backupIncludeVideos: (v) => bool(v, true),
  lastBackupAt: (v) => (typeof v === 'string' && !Number.isNaN(new Date(v).getTime()) ? v : null),
  lastBackupBytes: (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null),
  sampleLoaded: (v) => bool(v, false),
  restoreId: (v) => (typeof v === 'string' && v ? v : null),
};

/** All settings, defaults for keys never written or unreadable. */
export function getSettings(db: AppDb): AppSettings {
  const out = { ...DEFAULT_SETTINGS } as Record<SettingKey, unknown>;
  for (const row of rawRows<{ key: string; value: string }>(db, 'select "key", "value" from "settings"')) {
    const k = row.key as SettingKey;
    if (!(k in NORMALIZE)) continue;
    try {
      out[k] = NORMALIZE[k](JSON.parse(row.value));
    } catch {
      // Keep the default.
    }
  }
  return out as unknown as AppSettings;
}

export function getSetting<K extends SettingKey>(db: AppDb, key: K): AppSettings[K] {
  const row = rawRows<{ value: string }>(db, 'select "value" from "settings" where "key" = ?', [key])[0];
  if (!row) return DEFAULT_SETTINGS[key];
  try {
    return NORMALIZE[key](JSON.parse(row.value));
  } catch {
    return DEFAULT_SETTINGS[key];
  }
}

/** Writes only the keys given (whole value per key). Values are normalised first: what is stored reads back the same. */
export function updateSettings(db: AppDb, patch: Partial<AppSettings>): void {
  for (const [key, value] of Object.entries(patch) as [SettingKey, unknown][]) {
    if (value === undefined || !(key in NORMALIZE)) continue;
    const json = JSON.stringify(NORMALIZE[key](value));
    rawRun(db, 'insert into "settings" ("key", "value") values (?, ?) on conflict ("key") do update set "value" = excluded."value"', [key, json]);
  }
}

/** Back to the default (row removed). */
export function resetSettings(db: AppDb, keys: readonly SettingKey[]): void {
  for (const k of keys) rawRun(db, 'delete from "settings" where "key" = ?', [k]);
}
