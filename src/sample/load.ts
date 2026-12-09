/**
 * Loads the §8 sample through the real services (same rules, same files as a user's saves). `__DEV__` / Jest only:
 * the dev screen (app/dev) calls `loadSampleData(appDeps, images)`.
 */
import { getSetting, updateSettings } from '@/db/repos/settings';
import { saveImportedDesign, toggleFavorite } from '@/services/designs';
import type { AppDeps } from '@/services/ports';
import { saveResult } from '@/services/results';
import type { StoredDesignRef } from '@/domain/types';

import { SAMPLE_DESIGN, SAMPLE_FAVORITES, SAMPLE_RESULTS } from './sampleData';

/** Where the sample pictures come from: a temp file uri per picture (outside the app; the services move it in). */
export interface SampleImages {
  /** A PNG of lines for the imported design. */
  design(): Promise<string>;
  /** A photo (JPEG) for result `key`, or the MP4 + a thumbnail for the video. */
  result(key: string, kind: 'photo' | 'video'): Promise<{ fileUri: string; thumbUri?: string }>;
}

export async function loadSampleData(deps: AppDeps, images: SampleImages): Promise<{ resultIds: number[]; designId: number }> {
  if (getSetting(deps.db, 'sampleLoaded')) throw new Error('Sample data is already loaded');
  for (const id of [...SAMPLE_FAVORITES].reverse()) toggleFavorite(deps, id);
  const d = await saveImportedDesign(deps, { ...SAMPLE_DESIGN, imageUri: await images.design() });
  if (!d.ok) throw new Error(`sample design: ${d.error}`);
  const resultIds: number[] = [];
  // Oldest first, so "saved at" follows the days (For chips: most recently used first).
  for (const r of [...SAMPLE_RESULTS].reverse()) {
    const pic = await images.result(r.key, r.kind);
    const designRef = (r.design === 'sample-design' ? `user:${d.id}` : r.design) as StoredDesignRef | null;
    const saved = await saveResult(deps, {
      kind: r.kind,
      fileUri: pic.fileUri,
      thumbUri: pic.thumbUri,
      durationMs: r.durationMs,
      designRef,
      person: r.person,
      occasion: r.occasion,
      drawnOn: r.drawnOn,
      date: r.date,
      note: r.note,
    });
    if (!saved.ok) throw new Error(`sample result ${r.key}: ${JSON.stringify(saved.errors)}`);
    resultIds.unshift(saved.id);
  }
  updateSettings(deps.db, { sampleLoaded: true });
  return { resultIds, designId: d.id };
}
