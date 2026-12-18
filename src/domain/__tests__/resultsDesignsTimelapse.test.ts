import {
  ME,
  defaultDrawnOn,
  draftChanged,
  filterResults,
  formatDuration,
  groupByMonth,
  newDraft,
  peopleOf,
  personSuggestions,
  validateResult,
  type ResultLike,
} from '../results';
import {
  MAX_RECORDING_MS,
  canStartRecording,
  elapsedMs,
  estimateVideoMs,
  formatRecordingClock,
  framesFor,
  normalizeInterval,
  pauseClock,
  progressPercent,
  resumeClock,
  shouldAutoStop,
  startClock,
} from '../timelapsePlan';
import { designLabel, imageSizeProblem, nextDefaultName, uniqueDesignName, validateDesignName } from '../userDesigns';

const TODAY = '2026-12-08';

describe('§3.10 result fields', () => {
  const ok = newDraft(TODAY, 'hand');

  it('a new draft: today, Drawn on by mode', () => {
    expect(ok).toEqual({ person: '', occasion: null, drawnOn: 'hand', date: TODAY, note: '' });
    expect(defaultDrawnOn('paper')).toBe('paper');
    expect(defaultDrawnOn('lightbox')).toBe('paper');
    expect(defaultDrawnOn(null)).toBeNull();
    expect(validateResult(ok, TODAY)).toEqual([]);
  });

  it('For ≤ 40, Note ≤ 500 characters (emoji count once, spaces trimmed)', () => {
    expect(validateResult({ ...ok, person: 'a'.repeat(40) }, TODAY)).toEqual([]);
    expect(validateResult({ ...ok, person: ` ${'a'.repeat(40)} ` }, TODAY)).toEqual([]);
    expect(validateResult({ ...ok, person: 'a'.repeat(41) }, TODAY)).toEqual([{ field: 'person', code: 'too_long' }]);
    expect(validateResult({ ...ok, note: '🌸'.repeat(500) }, TODAY)).toEqual([]);
    expect(validateResult({ ...ok, note: 'x'.repeat(501) }, TODAY)).toEqual([{ field: 'note', code: 'too_long' }]);
  });

  it('Date ≤ today', () => {
    expect(validateResult({ ...ok, date: '2026-12-09' }, TODAY)).toEqual([{ field: 'date', code: 'future' }]);
    expect(validateResult({ ...ok, date: '2025-01-31' }, TODAY)).toEqual([]);
    expect(validateResult({ ...ok, date: '2026-02-30' }, TODAY)).toEqual([{ field: 'date', code: 'invalid' }]);
  });

  it('"Discard photo?" only after something changed', () => {
    expect(draftChanged({ ...ok, note: '  ' }, ok)).toBe(false);
    expect(draftChanged({ ...ok, person: 'Aisha' }, ok)).toBe(true);
    expect(draftChanged({ ...ok, occasion: 'eid' }, ok)).toBe(true);
  });

  it('For suggestions: Me first, used names newest first, no case duplicates, narrowed by typing', () => {
    expect(personSuggestions(['Priya', 'aisha', 'Aisha', 'me'])).toEqual([ME, 'Priya', 'aisha']);
    expect(personSuggestions(['Priya', 'Aisha', 'Amna'], 'a')).toEqual(['Aisha', 'Amna']);
    expect(personSuggestions(['Priya'], 'priya')).toEqual([]); // already typed in full
    expect(personSuggestions(Array.from({ length: 20 }, (_, i) => `P${i}`))).toHaveLength(8);
  });
});

describe('§3.10 list: groups by month newest first, chips', () => {
  const r = (id: number, date: string, occasion: ResultLike['occasion'], person: string, createdAt = `${date}T10:00:00Z`): ResultLike => ({
    id,
    date,
    createdAt,
    occasion,
    person,
  });
  const list = [r(1, '2026-11-02', 'wedding', 'Me'), r(2, '2026-12-08', 'eid', 'Aisha'), r(3, '2026-12-01', 'wedding', 'aisha '), r(4, '2026-12-08', null, '', '2026-12-08T12:00:00Z')];

  it('months newest first, newest inside each', () => {
    expect(groupByMonth(list).map((g) => [g.month, g.items.map((i) => i.id)])).toEqual([
      ['2026-12', [4, 2, 3]],
      ['2026-11', [1]],
    ]);
  });

  it('Occasion chip and For filter (case / spaces ignored)', () => {
    expect(filterResults(list, { occasion: 'wedding', person: null }).map((x) => x.id)).toEqual([1, 3]);
    expect(filterResults(list, { occasion: null, person: 'AISHA' }).map((x) => x.id)).toEqual([2, 3]);
    expect(filterResults(list, { occasion: 'eid', person: 'Me' })).toEqual([]);
    expect(peopleOf(list)).toEqual(['Aisha', 'Me']);
  });

  it('video length "0:21"', () => {
    expect(formatDuration(21_000)).toBe('0:21');
    // A very short timelapse (a few frames): never "0:00".
    expect(formatDuration(400)).toBe('0:01');
    expect(formatDuration(1)).toBe('0:01');
    // One-frame MP4: duration 0 — still a video, "0:01"; same for an unknown length.
    expect(formatDuration(0)).toBe('0:01');
    expect(formatDuration(-5)).toBe('0:01');
    expect(formatDuration(Number.NaN)).toBe('0:01');
    expect(formatDuration(125_400)).toBe('2:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
});

describe('§3.9 imported design names', () => {
  it('"My design N": one more than the highest', () => {
    expect(nextDefaultName([])).toBe('My design 1');
    expect(nextDefaultName(['My design 1', 'my design 3', 'Lotus'])).toBe('My design 4');
    expect(nextDefaultName(['My design 2 (2)'])).toBe('My design 3');
  });

  it('1–40 characters', () => {
    expect(validateDesignName('   ')).toBe('empty');
    expect(validateDesignName('x'.repeat(40))).toBeNull();
    expect(validateDesignName('x'.repeat(41))).toBe('too_long');
  });

  it('a taken name gets " (2)", " (3)" and still fits 40', () => {
    expect(uniqueDesignName('Lotus', ['lotus'])).toBe('Lotus (2)');
    expect(uniqueDesignName('Lotus', ['Lotus', 'Lotus (2)'])).toBe('Lotus (3)');
    expect(uniqueDesignName('  Rose   vine ', [])).toBe('Rose vine');
    const long = 'x'.repeat(40);
    const u = uniqueDesignName(long, [long]);
    expect(u).toBe(`${'x'.repeat(36)} (2)`);
    expect([...u].length).toBe(40);
  });

  it('label of a result\'s design: catalog / mine / "Deleted design" / none', () => {
    const lookup = { catalog: (id: string) => (id === 'palm-lotus-01' ? { name: 'Lotus Palm Bloom' } : undefined), userName: (id: number) => (id === 3 ? 'Mum’s rose' : undefined) };
    expect(designLabel('catalog:palm-lotus-01', lookup)).toEqual({ kind: 'catalog', id: 'palm-lotus-01', name: 'Lotus Palm Bloom' });
    expect(designLabel('user:3', lookup)).toEqual({ kind: 'user', id: 3, name: 'Mum’s rose' });
    expect(designLabel('deleted', lookup)).toEqual({ kind: 'deleted' });
    expect(designLabel('user:9', lookup)).toEqual({ kind: 'deleted' });
    expect(designLabel('catalog:removed-in-1.1', lookup)).toEqual({ kind: 'deleted' });
    expect(designLabel(null, lookup)).toEqual({ kind: 'none' });
  });

  it('S-07 image size checks', () => {
    expect(imageSizeProblem(299, 200)).toBe('too_small');
    expect(imageSizeProblem(300, 120)).toBeNull();
    expect(imageSizeProblem(0, 0)).toBe('unreadable');
  });
});

describe('§3.8 timelapse plan', () => {
  it('10 minutes at 1 s → 600 frames → 20 s of video at 30 fps', () => {
    expect(framesFor(10 * 60_000, 1000)).toBe(600);
    expect(estimateVideoMs(10 * 60_000, 1000)).toBe(20_000);
    expect(estimateVideoMs(10 * 60_000, 500)).toBe(40_000);
    expect(estimateVideoMs(10 * 60_000, 2000)).toBe(10_000);
  });

  it('intervals 0.5 / 1 / 2 s; anything else → 1 s', () => {
    expect(normalizeInterval(500)).toBe(500);
    expect(normalizeInterval(2000)).toBe(2000);
    expect(normalizeInterval(1500)).toBe(1000);
  });

  it('≥ 300 MB free to start', () => {
    expect(canStartRecording(300 * 1024 * 1024)).toBe(true);
    expect(canStartRecording(300 * 1024 * 1024 - 1)).toBe(false);
  });

  it('the clock counts drawing time only; pauses do not count; stops itself at 60 minutes', () => {
    let c = startClock(0);
    expect(elapsedMs(c, 204_000)).toBe(204_000);
    expect(formatRecordingClock(elapsedMs(c, 204_000))).toBe('03:24');
    c = pauseClock(c, 204_000);
    expect(elapsedMs(c, 900_000)).toBe(204_000);
    c = resumeClock(c, 900_000);
    expect(elapsedMs(c, 901_000)).toBe(205_000);
    expect(shouldAutoStop(c, 900_000 + MAX_RECORDING_MS)).toBe(true);
    expect(elapsedMs(c, 1e12)).toBe(MAX_RECORDING_MS);
    expect(formatRecordingClock(MAX_RECORDING_MS)).toBe('60:00');
    expect(framesFor(2 * MAX_RECORDING_MS, 1000)).toBe(3600);
  });

  it('progress %', () => {
    expect(progressPercent(42, 100)).toBe(42);
    expect(progressPercent(5, 0)).toBe(0);
    expect(progressPercent(150, 100)).toBe(100);
  });
});
