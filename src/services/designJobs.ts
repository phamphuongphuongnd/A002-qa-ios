/**
 * S-07 "Save" without the wait (Phương 10/12: Make lines → Save → My designs ~2 s on the A13, target ~0.5 s).
 *
 * Save writes the design at once with the 720 px preview already on screen as its file, and leaves the crop it came
 * from in design-jobs/; the full-size line art (≤ 2,048 px) is drawn afterwards and swapped in. The job IS that file —
 * its name carries everything needed (`<id>_<detail>_<0|1 inverted>_<preview file name>.jpg`), so there is no second
 * write that a kill could split from it:
 *   killed before the crop is moved → the design keeps its preview (nothing lost, just smaller);
 *   killed while drawing            → the job is still there: the next start (runStartupHousekeeping) draws it again;
 *   deleted / restored over meanwhile → the row no longer points at the preview: the job is dropped.
 * design-jobs/ is outside designs/ (orphan clean-up, backups) and inside APP_ROOTS (Delete all data).
 */
import { getUserDesign, insertUserDesign, replaceUserDesignFile, userDesignNames } from '@/db/repos/designs';
import { devLog } from '@/diag/devLog';
import { clampDetail, uniqueDesignName, validateDesignName } from '@/domain/userDesigns';

import type { SaveDesignResult } from './designs';
import { DESIGN_JOBS_DIR, DESIGNS_DIR, designPath } from './paths';
import type { AppDeps } from './ports';

/** Draws the full-size line art of `sourceUri` into a new file outside the app's folders; resolves its uri. */
export type DrawDesign = (sourceUri: string, opts: { detail: number; inverted: boolean }) => Promise<string>;

export interface QuickDesignInput {
  /** The 720 px preview PNG on screen (cache) — the design's file until the full one is drawn. */
  previewUri: string;
  /** The crop (≤ 2,048 px JPEG, cache) the full-size lines are drawn from. */
  sourceUri: string;
  /** Size of the full-size file to come (processSize of the crop). */
  width: number;
  height: number;
  detail: number;
  inverted: boolean;
  name: string;
}

export interface DesignJob {
  path: string;
  id: number;
  detail: number;
  inverted: boolean;
  /** The design's current (preview) file. */
  preview: string;
}

const JOB = /^(\d+)_(\d+)_([01])_(d-[A-Za-z0-9-]+\.png)\.jpg$/;

export function jobPath(id: number, detail: number, inverted: boolean, previewPath: string): string {
  return `${DESIGN_JOBS_DIR}/${id}_${clampDetail(detail)}_${inverted ? 1 : 0}_${previewPath.slice(DESIGNS_DIR.length + 1)}.jpg`;
}

export function parseJob(path: string): DesignJob | null {
  const m = JOB.exec(path.slice(DESIGN_JOBS_DIR.length + 1));
  if (!m) return null;
  return { path, id: Number(m[1]), detail: Number(m[2]), inverted: m[3] === '1', preview: `${DESIGNS_DIR}/${m[4]}` };
}

/** S-07 "Save" (lines): row + preview file now, the full-size file later (finishDesignJobs). */
export async function saveDesignQuickly(deps: AppDeps, input: QuickDesignInput): Promise<SaveDesignResult> {
  const error = validateDesignName(input.name);
  if (error) return { ok: false, error };
  const at = deps.clock.now();
  const name = uniqueDesignName(input.name, userDesignNames(deps.db));
  const path = designPath(at, deps.token(), 'png');
  let dropPreview: () => void;
  try {
    dropPreview = await deps.files.importFile(input.previewUri, path);
  } catch (e) {
    deps.files.deleteFile(path);
    throw e;
  }
  let id: number;
  try {
    id = insertUserDesign(deps.db, {
      name,
      filePath: path,
      width: Math.round(input.width),
      height: Math.round(input.height),
      mode: 'lines',
      detail: clampDetail(input.detail),
      inverted: input.inverted,
      createdAt: at.toISOString(),
    });
  } catch (e) {
    deps.files.deleteFile(path);
    throw e;
  }
  dropPreview();
  try {
    (await deps.files.importFile(input.sourceUri, jobPath(id, input.detail, input.inverted, path)))();
  } catch {
    // The design is saved; it keeps the preview as its file.
  }
  return { ok: true, id, name };
}

async function finishOne(deps: AppDeps, path: string, draw: DrawDesign): Promise<void> {
  const job = parseJob(path);
  if (!job) return deps.files.deleteFile(path);
  if (getUserDesign(deps.db, job.id)?.filePath !== job.preview) return deps.files.deleteFile(path);
  const started = Date.now();
  try {
    const out = await draw(deps.files.uri(job.path), { detail: job.detail, inverted: job.inverted });
    const full = designPath(deps.clock.now(), deps.token(), 'png');
    const dropOut = await deps.files.importFile(out, full);
    // The row moves to the full file in the same synchronous step that checks it still shows the preview.
    if (replaceUserDesignFile(deps.db, job.id, job.preview, full)) deps.files.deleteFile(job.preview);
    else deps.files.deleteFile(full);
    dropOut();
    devLog(`[design] full-size file for #${job.id} in ${Date.now() - started} ms`);
  } catch (e) {
    // Can't be drawn (a broken crop): the design keeps its preview rather than retrying at every start.
    devLog(`[design] full-size file for #${job.id} failed: ${String(e)}`);
  }
  deps.files.deleteFile(job.path);
}

let running: Promise<void> | null = null;
let again = false;

/**
 * Draws every waiting job, one at a time (after S-07 "Save", and at app start for jobs a kill left). A call while it
 * runs makes it look again once done; resolves when nothing is left. Never throws.
 */
export function finishDesignJobs(deps: AppDeps, draw: DrawDesign): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  const run = async () => {
    do {
      again = false;
      let paths: string[] = [];
      try {
        paths = deps.files.list(DESIGN_JOBS_DIR);
      } catch {
        // next start
      }
      for (const p of paths) {
        try {
          await finishOne(deps, p, draw);
        } catch {
          // next start
        }
      }
    } while (again);
  };
  running = run().finally(() => {
    running = null;
  });
  return running;
}
