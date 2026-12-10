/**
 * A recycled grid cell that switches design must mount a fresh SVG tree: re-using the old native paths removed their
 * `fill`, which react-native-svg paints black (API 37 release, Royal Bridal Mandala after search → clear).
 */
import { act } from 'react';
import { createRoot } from 'test-renderer';

const mockMounts: string[] = [];
jest.mock('react-native-svg', () => {
  const actual = jest.requireActual('react-native-svg');
  return {
    ...actual,
    SvgAst: function MockSvgAst() {
      jest.requireActual('react').useEffect(() => void mockMounts.push('mount'), []);
      return null;
    },
  };
});

/* eslint-disable import/first -- after the mocks */
import { PatternArt } from '../art';
/* eslint-enable import/first */

it('a new design (or step) in the same cell mounts a new SVG tree', async () => {
  const root = createRoot();
  await act(async () => root.render(<PatternArt id="palm-bridal-01" color="#7A3A12" />));
  await act(async () => root.render(<PatternArt id="palm-lotus-01" color="#7A3A12" />));
  await act(async () => root.render(<PatternArt id="palm-lotus-01" color="#7A3A12" step={1} />));
  await act(async () => root.render(<PatternArt id="palm-lotus-01" color="#7A3A12" step={1} />));
  expect(mockMounts).toHaveLength(3);
});
