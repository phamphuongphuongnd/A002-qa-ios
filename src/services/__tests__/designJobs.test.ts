import { deleteUserDesignRow, getUserDesign, listUserDesigns } from '@/db/repos/designs';

import { deleteDesign } from '../designs';
import { finishDesignJobs, jobPath, parseJob, saveDesignQuickly, type DrawDesign } from '../designJobs';
import { cleanUpOnStart, deleteAllData } from '../housekeeping';
import { DESIGN_JOBS_DIR } from '../paths';
import { makeTestDeps, type TestDeps } from '../testing/fakes';

const FULL = new Uint8Array([7, 7, 7, 7]);

function drawer(deps: TestDeps, opts: { fail?: boolean } = {}) {
  const calls: { src: string; detail: number; inverted: boolean }[] = [];
  const draw: DrawDesign = async (src, o) => {
    calls.push({ src, ...o });
    if (opts.fail) throw new Error('broken crop');
    return deps.files.temp(`full-${calls.length}.png`, FULL);
  };
  return { draw, calls };
}

async function quickSave(deps: TestDeps, name = 'My design 1', o: { detail?: number; inverted?: boolean } = {}) {
  const r = await saveDesignQuickly(deps, {
    previewUri: deps.files.temp(`preview-${name}.png`, new Uint8Array([1])),
    sourceUri: deps.files.temp(`crop-${name}.jpg`, new Uint8Array([2])),
    width: 2048,
    height: 1536,
    detail: o.detail ?? 5,
    inverted: o.inverted ?? false,
    name,
  });
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe('S-07 Save: preview now, full-size file next (designJobs)', () => {
  it('job names round-trip', () => {
    const p = jobPath(12, 7, true, 'designs/d-20261210-101500-t1.png');
    expect(p).toBe('design-jobs/12_7_1_d-20261210-101500-t1.png.jpg');
    expect(parseJob(p)).toEqual({ path: p, id: 12, detail: 7, inverted: true, preview: 'designs/d-20261210-101500-t1.png' });
    expect(parseJob('design-jobs/junk.jpg')).toBeNull();
  });

  it('save writes the row with the preview at once and leaves the crop as a job', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps, 'Lotus', { detail: 8, inverted: true });
    const row = getUserDesign(deps.db, r.id)!;
    expect(row).toMatchObject({ name: 'Lotus', width: 2048, height: 1536, mode: 'lines', detail: 8, inverted: true });
    expect(deps.files.files.get(row.filePath)).toEqual(new Uint8Array([1]));
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([jobPath(r.id, 8, true, row.filePath)]);
  });

  it('the full-size file replaces the preview; the job and the preview file go', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps, 'Lotus', { detail: 3 });
    const preview = getUserDesign(deps.db, r.id)!.filePath;
    const { draw, calls } = drawer(deps);
    await finishDesignJobs(deps, draw);
    expect(calls).toEqual([{ src: `file:///doc/${jobPath(r.id, 3, false, preview)}`, detail: 3, inverted: false }]);
    const row = getUserDesign(deps.db, r.id)!;
    expect(row.filePath).not.toBe(preview);
    expect(row.filePath).toMatch(/^designs\/d-.*\.png$/);
    expect(deps.files.files.get(row.filePath)).toEqual(FULL);
    expect(deps.files.exists(preview)).toBe(false);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([]);
  });

  it('a name problem saves nothing and moves nothing', async () => {
    const deps = makeTestDeps();
    const previewUri = deps.files.temp('p.png');
    const out = await saveDesignQuickly(deps, { previewUri, sourceUri: deps.files.temp('c.jpg'), width: 10, height: 10, detail: 5, inverted: false, name: ' ' });
    expect(out).toEqual({ ok: false, error: 'empty' });
    expect(deps.files.outside.has(previewUri)).toBe(true);
    expect(listUserDesigns(deps.db)).toEqual([]);
  });

  it('killed before the crop moved: the design keeps its preview, no job', async () => {
    const deps = makeTestDeps();
    const sourceUri = deps.files.temp('c.jpg');
    const realImport = deps.files.importFile;
    deps.files.importFile = async (from, to) => {
      if (from === sourceUri) throw new Error('killed');
      return realImport(from, to);
    };
    const r = await saveDesignQuickly(deps, { previewUri: deps.files.temp('p.png'), sourceUri, width: 10, height: 10, detail: 5, inverted: false, name: 'A' });
    expect(r.ok).toBe(true);
    expect(deps.files.exists(getUserDesign(deps.db, r.ok ? r.id : -1)!.filePath)).toBe(true);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([]);
  });

  it('killed while drawing: the next start finds the job and finishes it; the orphan clean-up leaves both alone', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps);
    // (the app died here) — next start: orphan clean-up first, then the jobs.
    expect(cleanUpOnStart(deps).orphans).toBe(0);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toHaveLength(1);
    await finishDesignJobs(deps, drawer(deps).draw);
    expect(deps.files.files.get(getUserDesign(deps.db, r.id)!.filePath)).toEqual(FULL);
  });

  it('killed after the full file landed but before the row moved: the clean-up drops it, the job runs again', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps);
    const preview = getUserDesign(deps.db, r.id)!.filePath;
    deps.files.files.set('designs/d-20261208-100000-zz.png', FULL); // the stray full-size file
    expect(cleanUpOnStart(deps).orphans).toBe(1);
    await finishDesignJobs(deps, drawer(deps).draw);
    expect(getUserDesign(deps.db, r.id)!.filePath).not.toBe(preview);
    expect(deps.files.list('designs')).toEqual([getUserDesign(deps.db, r.id)!.filePath]);
  });

  it('design deleted before its job ran: job dropped, nothing drawn', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps);
    deleteUserDesignRow(deps.db, r.id);
    const { draw, calls } = drawer(deps);
    await finishDesignJobs(deps, draw);
    expect(calls).toEqual([]);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([]);
  });

  it('design deleted while drawing: the drawn file is not kept', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps);
    const draw: DrawDesign = async () => {
      deleteDesign(deps, r.id); // S-10 Delete: row + preview file
      return deps.files.temp('full.png', FULL);
    };
    await finishDesignJobs(deps, draw);
    expect(deps.files.list('designs')).toEqual([]);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([]);
  });

  it('a crop that cannot be drawn: the design keeps its preview, the job is not retried forever', async () => {
    const deps = makeTestDeps();
    const r = await quickSave(deps);
    const preview = getUserDesign(deps.db, r.id)!.filePath;
    await finishDesignJobs(deps, drawer(deps, { fail: true }).draw);
    expect(getUserDesign(deps.db, r.id)!.filePath).toBe(preview);
    expect(deps.files.exists(preview)).toBe(true);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([]);
  });

  it('two saves in a row: a call while it runs is picked up, each drawn once', async () => {
    const deps = makeTestDeps();
    const a = await quickSave(deps, 'A');
    const { draw, calls } = drawer(deps);
    const first = finishDesignJobs(deps, draw);
    const b = await quickSave(deps, 'B');
    const second = finishDesignJobs(deps, draw);
    await Promise.all([first, second]);
    expect(calls).toHaveLength(2);
    for (const id of [a.id, b.id]) expect(deps.files.files.get(getUserDesign(deps.db, id)!.filePath)).toEqual(FULL);
  });

  it('Delete all data empties design-jobs/ too', async () => {
    const deps = makeTestDeps();
    await quickSave(deps);
    deleteAllData(deps);
    expect(deps.files.list(DESIGN_JOBS_DIR)).toEqual([]);
  });
});
