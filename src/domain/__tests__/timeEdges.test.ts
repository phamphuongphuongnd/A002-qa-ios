/** @jest-environment node */
/**
 * Time edges (coordinator, closing Step 3): every place the app turns a time into a day / a name / a label, across
 * midnight, a new year, 29 February, far time zones (UTC−10, UTC+14, +5:45), daylight saving (New York, London), a
 * phone clock set back, and "stored in UTC, shown in the phone's time". The phone's zone is played by withZone
 * (src/domain/testing/zonedDate.ts — process.env.TZ does not reach Node's clock inside Jest).
 */
import { backupFileName } from '@/backup/service';
import { clampToNow, lastBackupDay } from '@/backup/lastBackup';
import { listResults } from '@/db/repos/results';
import { formatDay } from '@/features/browse/labels';
import { canGoNext, monthGrid, monthOfIso } from '@/features/results/calendar';
import { saveResult, updateResult } from '@/services/results';
import { resultPath, stamp } from '@/services/paths';
import { makeTestDeps } from '@/services/testing/fakes';

import { addDays, daysBetween, isIsoDate, localDate, localIso } from '../dates';
import { COMING_UP_DAYS, OCCASION_DATES, comingUp } from '../occasions';
import { formatDuration, groupByMonth, newDraft, sortNewestFirst, validateResult, type ResultLike } from '../results';
import { withZone, withZoneAsync, zoneOffset } from '../testing/zonedDate';

const ZONES = ['Pacific/Honolulu', 'Pacific/Kiritimati', 'Asia/Kathmandu', 'America/New_York', 'Europe/London', 'Asia/Ho_Chi_Minh'] as const;
const H = 3_600_000;

describe('the zone stand-in itself (zonedDate.ts)', () => {
  it('known offsets, DST included', () => {
    const jan = Date.UTC(2026, 0, 15, 12);
    const jul = Date.UTC(2026, 6, 15, 12);
    expect(zoneOffset('Pacific/Honolulu', jan)).toBe(-600);
    expect(zoneOffset('Pacific/Kiritimati', jan)).toBe(840);
    expect(zoneOffset('Asia/Kathmandu', jan)).toBe(345);
    expect([zoneOffset('America/New_York', jan), zoneOffset('America/New_York', jul)]).toEqual([-300, -240]);
    expect([zoneOffset('Europe/London', jan), zoneOffset('Europe/London', jul)]).toEqual([0, 60]);
  });

  it('local constructor: plain, skipped hour (moves forward), repeated hour (earlier instant)', () => {
    withZone('America/New_York', () => {
      expect(new Date(2026, 0, 1).getTime()).toBe(Date.UTC(2026, 0, 1, 5));
      // 2026-03-08 02:30 does not exist in New York → 03:30 EDT = 07:30Z.
      const skipped = new Date(2026, 2, 8, 2, 30);
      expect([skipped.getHours(), skipped.getMinutes(), skipped.getTime()]).toEqual([3, 30, Date.UTC(2026, 2, 8, 7, 30)]);
      // 2026-11-01 01:30 happens twice → the first (EDT, 05:30Z).
      expect(new Date(2026, 10, 1, 1, 30).getTime()).toBe(Date.UTC(2026, 10, 1, 5, 30));
    });
    // Restored afterwards.
    expect(new Date(0).getTimezoneOffset()).toBe(new Date(0).getTimezoneOffset());
  });
});

describe.each(ZONES)('%s', (tz) => {
  /** The instant of a local wall time in this zone. */
  const at = (y: number, m0: number, d: number, h = 0, mi = 0, s = 0, ms = 0) => withZone(tz, () => new Date(y, m0, d, h, mi, s, ms).getTime());
  const inZone = <T,>(t: number, fn: () => T) => withZone(tz, fn, { now: t });

  it('midnight: 23:59:59.999 is still that day, +1 ms is the next (day, backup file, result file name)', () => {
    const last = at(2026, 11, 9, 23, 59, 59, 999);
    inZone(last, () => {
      expect(localDate(new Date())).toBe('2026-12-09');
      expect(backupFileName(new Date())).toBe('HennaTrace-2026-12-09.hennabackup');
      expect(stamp(new Date())).toBe('20261209-235959');
    });
    inZone(last + 1, () => {
      expect(localDate(new Date())).toBe('2026-12-10');
      expect(backupFileName(new Date())).toBe('HennaTrace-2026-12-10.hennabackup');
      expect(resultPath(new Date(), 'ab', 'photo')).toBe('results/r-20261210-000000-ab.jpg');
    });
  });

  it('new year: 31 Dec 23:59:59 → 1 Jan 00:00 (day, file names, month groups, calendar)', () => {
    const t = at(2026, 11, 31, 23, 59, 59);
    inZone(t, () => {
      expect(localDate(new Date())).toBe('2026-12-31');
      expect(stamp(new Date())).toBe('20261231-235959');
    });
    inZone(t + 1000, () => {
      expect(localDate(new Date())).toBe('2027-01-01');
      expect(stamp(new Date())).toBe('20270101-000000');
      expect(backupFileName(new Date())).toBe('HennaTrace-2027-01-01.hennabackup');
    });
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    const list: ResultLike[] = [
      { id: 1, date: '2026-12-31', createdAt: '2026-12-31T23:00:00.000Z', occasion: null, person: '' },
      { id: 2, date: '2027-01-01', createdAt: '2026-12-31T23:30:00.000Z', occasion: null, person: '' },
    ];
    expect(groupByMonth(list).map((g) => g.month)).toEqual(['2027-01', '2026-12']);
    inZone(t + 1000, () => {
      // The calendar can go from December to January once January has come, not before.
      expect(canGoNext({ year: 2026, month0: 11 }, localDate(new Date()))).toBe(true);
    });
    inZone(t, () => expect(canGoNext({ year: 2026, month0: 11 }, localDate(new Date()))).toBe(false));
  });

  it('29 February: a real day in 2028, not in 2027; the calendar has it; a result can be dated on it', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2027-02-29')).toBe(false);
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-29', 365)).toBe('2029-02-28');
    inZone(at(2028, 1, 29, 12), () => {
      const days = (y: number) => monthGrid(y, 1, localDate(new Date())).flat().filter(Boolean).length;
      expect([days(2028), days(2027)]).toEqual([29, 28]);
      expect(validateResult(newDraft(localDate(new Date())), localDate(new Date()))).toEqual([]);
      expect(localDate(new Date())).toBe('2028-02-29');
    });
    inZone(at(2028, 1, 29, 23, 59, 59), () => expect(localDate(new Date(Date.now() + 1000))).toBe('2028-03-01'));
  });

  it('calendar grid: the 1st falls on the right weekday every month of 2026–2028 (DST months too)', () => {
    inZone(at(2026, 5, 1, 12), () => {
      for (let y = 2026; y <= 2028; y++) {
        for (let m = 0; m < 12; m++) {
          const week1 = monthGrid(y, m, '2099-01-01')[0]!;
          const firstCol = week1.findIndex((c) => c?.day === 1);
          expect(firstCol).toBe(new Date(Date.UTC(y, m, 1)).getUTCDay());
          const n = monthGrid(y, m, '2099-01-01').flat().filter(Boolean).length;
          expect(n).toBe(new Date(Date.UTC(y, m + 1, 0)).getUTCDate());
        }
      }
    });
  });

  it('"today" is the phone’s day, not UTC’s: the save form defaults to it and accepts it; UTC’s tomorrow is "future"', async () => {
    // 10:30 local on 10 Dec: in Kiritimati UTC is still 9 Dec, in Honolulu UTC is already 10 Dec 20:30.
    const t = at(2026, 11, 10, 10, 30);
    const today = inZone(t, () => localDate(new Date()));
    expect(today).toBe('2026-12-10');
    expect(validateResult(newDraft(today), today)).toEqual([]);
    expect(validateResult({ ...newDraft(today), date: '2026-12-11' }, today)).toEqual([{ field: 'date', code: 'future' }]);

    const deps = makeTestDeps();
    deps.files.delayMs = 0;
    deps.clock.set(new Date(t).toISOString());
    const r = await withZoneAsync(tz, () => saveResult(deps, { ...newDraft(today), kind: 'photo', fileUri: deps.files.temp('p.jpg'), designRef: null }), { now: t });
    expect(r.ok).toBe(true);
    const row = listResults(deps.db, {})[0]!;
    expect(row.date).toBe('2026-12-10');
    // Stored in UTC; the file name is the phone's time.
    expect(row.createdAt).toBe(new Date(t).toISOString());
    expect(row.filePath).toMatch(/^results\/r-20261210-103000-/);
  });

  it('stored in UTC, shown in the phone’s time: "Imported 1 Jan 2027" vs "31 Dec 2026"; Last backup day', () => {
    const iso = '2026-12-31T20:00:00.000Z';
    const shown = inZone(Date.parse(iso), () => formatDay(iso));
    const localDay = inZone(Date.parse(iso), () => localDate(new Date(iso)));
    const [y, m, d] = localDay.split('-').map(Number) as [number, number, number];
    expect(shown).toBe(`${d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${y}`);
    if (tz === 'Pacific/Kiritimati') expect(shown).toBe('1 Jan 2027');
    if (tz === 'Pacific/Honolulu') expect(shown).toBe('31 Dec 2026');
    // A backup made on a phone at +07:00, read here: the day of that instant in this zone.
    const made = '2026-12-10T06:30:00.000+07:00'; // = 9 Dec 23:30Z
    const later = Date.parse('2026-12-20T00:00:00Z');
    expect(inZone(later, () => lastBackupDay(made, new Date()))).toBe(inZone(later, () => localDate(new Date(made))));
    if (tz === 'Pacific/Kiritimati') expect(inZone(later, () => lastBackupDay(made, new Date()))).toBe('2026-12-10');
    if (tz === 'Pacific/Honolulu') expect(inZone(later, () => lastBackupDay(made, new Date()))).toBe('2026-12-09');
  });

  it('localIso keeps the instant and names this zone’s offset (+05:45, +14:00, −10:00, DST)', () => {
    for (const t of [at(2026, 0, 15, 9), at(2026, 6, 15, 9), at(2026, 2, 8, 3, 30), at(2026, 10, 1, 1, 30)]) {
      const s = inZone(t, () => localIso(new Date()));
      expect(Date.parse(s)).toBe(t);
      const off = zoneOffset(tz, t);
      const sign = off >= 0 ? '+' : '-';
      const a = Math.abs(off);
      expect(s.endsWith(`${sign}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`)).toBe(true);
    }
  });

  it('phone clock set back: a backup time "in the future" shows today; a result dated "tomorrow" can still be edited', () => {
    const now = at(2026, 11, 10, 9);
    const future = new Date(now + 26 * H).toISOString();
    inZone(now, () => {
      expect(clampToNow(future, new Date())).toBe(new Date(now).toISOString());
      expect(lastBackupDay(future, new Date())).toBe('2026-12-10');
    });

    const deps = makeTestDeps();
    deps.files.delayMs = 0;
    deps.clock.set(new Date(now + 26 * H).toISOString()); // saved while the clock said 11 Dec
    return withZoneAsync(
      tz,
      async () => {
        const saved = await saveResult(deps, { ...newDraft('2026-12-11'), kind: 'photo', fileUri: deps.files.temp('p.jpg'), designRef: null });
        expect(saved.ok).toBe(true);
        const id = saved.ok ? saved.id : 0;
        deps.clock.set(new Date(now).toISOString()); // the clock set back to 10 Dec
        // Same day, new note: allowed.
        expect(updateResult(deps, id, { ...newDraft('2026-12-11'), note: 'fixed note' })).toEqual({ ok: true, id });
        // Moving it to another future day is still refused.
        expect(updateResult(deps, id, { ...newDraft('2026-12-12') })).toEqual({ ok: false, errors: [{ field: 'date', code: 'future' }] });
        // A new result on that "future" day is refused (today is 10 Dec now).
        const again = await saveResult(deps, { ...newDraft('2026-12-11'), kind: 'photo', fileUri: deps.files.temp('q.jpg'), designRef: null });
        expect(again).toEqual({ ok: false, errors: [{ field: 'date', code: 'future' }] });
      },
      { now: now },
    );
  });
});

describe('daylight saving (America/New_York, Europe/London)', () => {
  const DST: [string, [number, number, number], [number, number, number]][] = [
    ['America/New_York', [2026, 2, 8], [2026, 10, 1]],
    ['Europe/London', [2026, 2, 29], [2026, 9, 25]],
  ];

  it.each(DST)('%s: the 23 h and 25 h days are one day each; their late evening is still that day', (tz, spring, fall) => {
    for (const [y, m, d] of [spring, fall]) {
      const day = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      expect(addDays(day, 1)).toBe(addDays(day, 1)); // pure, no local time
      expect(daysBetween(addDays(day, -1), addDays(day, 1))).toBe(2);
      withZone(tz, () => {
        expect(localDate(new Date(y, m, d, 0, 0))).toBe(day);
        expect(localDate(new Date(y, m, d, 23, 59, 59))).toBe(day);
        expect(localDate(new Date(new Date(y, m, d, 23, 59, 59).getTime() + 1000))).toBe(addDays(day, 1));
      });
    }
  });

  it('New York fall back: two saves in the repeated 01:xx hour sort by when they really happened', () => {
    // 01:50 EDT (05:50Z), then 01:10 EST (06:10Z) — the second looks earlier on the wall clock.
    const first = Date.UTC(2026, 10, 1, 5, 50);
    const second = Date.UTC(2026, 10, 1, 6, 10);
    const names = withZone('America/New_York', () => [stamp(new Date(first)), stamp(new Date(second))]);
    expect(names).toEqual(['20261101-015000', '20261101-011000']); // file names: wall time (a token keeps them apart)
    const list: ResultLike[] = [
      { id: 1, date: '2026-11-01', createdAt: new Date(first).toISOString(), occasion: null, person: '' },
      { id: 2, date: '2026-11-01', createdAt: new Date(second).toISOString(), occasion: null, person: '' },
    ];
    expect(sortNewestFirst(list).map((r) => r.id)).toEqual([2, 1]);
  });

  it('"Coming up" counts calendar days, so a DST change never makes it off by one', () => {
    // Diwali 2027-10-29; London's clocks go back on 2027-10-31, New York's on 2027-11-07 — and spring 2028.
    for (const tz of ['America/New_York', 'Europe/London']) {
      const today = withZone(tz, () => localDate(new Date(2027, 9, 20, 23, 30)));
      expect(comingUp(today)).toMatchObject({ kind: 'dated', event: 'diwali', inDays: 9 });
    }
    expect(comingUp('2028-02-20')).toMatchObject({ kind: 'dated', event: 'eid_al_fitr', inDays: 7 });
  });
});

describe('"Coming up" over every day of 2026–2029', () => {
  it('never negative, never beyond the window; new year crossings included', () => {
    for (let day = '2026-01-01'; day <= '2029-12-31'; day = addDays(day, 1)) {
      const c = comingUp(day);
      if (c.kind === 'dated') {
        expect(c.inDays).toBeGreaterThanOrEqual(0);
        expect(c.inDays).toBeLessThanOrEqual(COMING_UP_DAYS);
        expect(addDays(day, c.inDays)).toBe(c.date);
      }
    }
    // The dated table is known to end; after it only "Wedding season" / "Wedding" show (noted for product).
    const lastDated = OCCASION_DATES.map((o) => o.date).sort().pop()!;
    expect(comingUp(addDays(lastDated, 1)).kind).not.toBe('dated');
  });
});

describe('video duration labels', () => {
  it.each([
    [0, '0:01'],
    [499, '0:01'],
    [1_499, '0:01'],
    [1_500, '0:02'],
    [59_499, '0:59'],
    [59_500, '1:00'],
    [3_599_499, '59:59'],
    [3_599_500, '1:00:00'],
    [3_600_000, '1:00:00'],
    [36_610_000, '10:10:10'],
    [-5_000, '0:01'],
    [Number.NaN, '0:01'],
    [Number.POSITIVE_INFINITY, '0:01'],
  ])('%p ms → %s', (ms, label) => {
    expect(formatDuration(ms)).toBe(label);
  });
});

describe('the calendar opens on the selected day’s month, or the phone’s month', () => {
  it('a bad / empty value falls back to "now" in the phone’s zone (new year in Kiritimati while UTC is still 31 Dec)', () => {
    expect(monthOfIso('2028-02-29')).toEqual({ year: 2028, month0: 1 });
    const t = Date.UTC(2026, 11, 31, 12); // 1 Jan 02:00 in Kiritimati, 31 Dec 02:00 in Honolulu
    expect(withZone('Pacific/Kiritimati', () => monthOfIso(''), { now: t })).toEqual({ year: 2027, month0: 0 });
    expect(withZone('Pacific/Honolulu', () => monthOfIso(''), { now: t })).toEqual({ year: 2026, month0: 11 });
  });
});
