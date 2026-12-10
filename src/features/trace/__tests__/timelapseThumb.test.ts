import { VIDEO_LONG_EDGE } from '@/domain/timelapsePlan';

import { THUMB_LONG_SIDE, timelapseThumbFrame } from '../timelapseThumb';

const overlay = { source: {} as never, design: { width: 800, height: 600 }, transform: {} as never, rotation: 0, opacity: 0.5 };

test('design in the timelapse: the thumbnail has it too, at the frames size (same overlay PNG)', () => {
  expect(timelapseThumbFrame('/c/t.jpg', true, overlay)).toEqual({ path: '/c/t.jpg', longSide: VIDEO_LONG_EDGE, overlay });
});

test('design not in the timelapse: a plain small thumbnail', () => {
  expect(timelapseThumbFrame('/c/t.jpg', false, overlay)).toEqual({ path: '/c/t.jpg', longSide: THUMB_LONG_SIDE });
});

test('no design loaded: a plain small thumbnail', () => {
  expect(timelapseThumbFrame('/c/t.jpg', true, undefined)).toEqual({ path: '/c/t.jpg', longSide: THUMB_LONG_SIDE });
});
