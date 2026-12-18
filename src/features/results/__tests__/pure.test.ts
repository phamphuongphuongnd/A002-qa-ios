/** @jest-environment node */
import { canGoNext, monthGrid, monthOfIso, shiftMonth } from '../calendar';
import { calendarTitle, dayLabel, drawnOnLabel, monthLabel, occasionLabel } from '../labels';
import { saveToPhotosWith, type PhotosPort } from '../photos';

describe('labels', () => {
  it('formats months and days the mockup way', () => {
    expect(monthLabel('2026-12')).toBe('December 2026');
    expect(monthLabel('2026-01')).toBe('January 2026');
    expect(monthLabel('bad')).toBe('bad');
    expect(dayLabel('2026-12-06')).toBe('6 Dec 2026');
    expect(dayLabel('2026-12-03T09:00:00.000+07:00')).toBe('3 Dec 2026');
    expect(dayLabel(null)).toBe('');
    expect(calendarTitle(2027, 9)).toBe('October 2027');
  });
  it('names occasions and surfaces', () => {
    expect(occasionLabel('karva_chauth')).toBe('Karva Chauth');
    expect(drawnOnLabel('paper')).toBe('Paper');
  });
});

describe('calendar (Date never after today, §3.10)', () => {
  it('lays out weeks Sunday first and disables days after max', () => {
    const weeks = monthGrid(2026, 11, '2026-12-08');
    // 1 Dec 2026 is a Tuesday.
    expect(weeks[0]!.slice(0, 2)).toEqual([null, null]);
    expect(weeks[0]![2]).toEqual({ day: 1, iso: '2026-12-01', disabled: false });
    const all = weeks.flat().filter(Boolean);
    expect(all).toHaveLength(31);
    expect(all.find((d) => d!.day === 8)!.disabled).toBe(false);
    expect(all.find((d) => d!.day === 9)!.disabled).toBe(true);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
  it('moves between months and stops at today', () => {
    expect(shiftMonth({ year: 2026, month0: 11 }, 1)).toEqual({ year: 2027, month0: 0 });
    expect(shiftMonth({ year: 2026, month0: 0 }, -1)).toEqual({ year: 2025, month0: 11 });
    expect(canGoNext({ year: 2026, month0: 11 }, '2026-12-08')).toBe(false);
    expect(canGoNext({ year: 2026, month0: 10 }, '2026-12-08')).toBe(true);
    expect(monthOfIso('2026-02-14')).toEqual({ year: 2026, month0: 1 });
    expect(monthGrid(2024, 1, '2030-01-01').flat().filter(Boolean)).toHaveLength(29);
  });
});

describe('Save to Photos (§6)', () => {
  const port = (p: Partial<PhotosPort> & { granted?: boolean }): PhotosPort & { saved: string[] } => {
    const saved: string[] = [];
    return { saved, request: p.request ?? (async () => ({ granted: p.granted ?? true, canAskAgain: true })), save: p.save ?? (async (u) => void saved.push(u)) };
  };
  it('saves when allowed', async () => {
    const p = port({});
    expect(await saveToPhotosWith(p, 'file:///a.jpg')).toBe('saved');
    expect(p.saved).toEqual(['file:///a.jpg']);
  });
  it('refused → denied, nothing saved', async () => {
    const p = port({ granted: false });
    expect(await saveToPhotosWith(p, 'file:///a.jpg')).toBe('denied');
    expect(p.saved).toEqual([]);
    expect(await saveToPhotosWith(port({ request: async () => Promise.reject(new Error('x')) }), 'u')).toBe('denied');
  });
  it('a save error is "failed", a permission error "denied"', async () => {
    expect(await saveToPhotosWith(port({ save: async () => Promise.reject(new Error('disk full')) }), 'u')).toBe('failed');
    expect(await saveToPhotosWith(port({ save: async () => Promise.reject(new Error('Missing PHOTO permission')) }), 'u')).toBe('denied');
  });
});
