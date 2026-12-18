/**
 * "Finish your timelapse?" (product.md §3.8, from A003 B-10): the app was closed while a timelapse was filmed, made or waiting
 * for "Save". Looked for once per start, a moment after the first screen. For the root, behind the first-open gate.
 */
import { useEffect, useState } from 'react';

import type { Leftover } from '@/timelapse/leftover';

/** After the first screen has settled; a start with nothing left costs one look at a folder. */
const LOOK_DELAY_MS = 1200;

export function LeftoverTimelapse({ ready }: { ready: boolean }) {
  const [left, setLeft] = useState<Leftover | null>(null);
  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => {
      // Read on demand: the recorder and its native module are not needed at a cold start.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { findLeftover } = require('@/timelapse/leftover') as typeof import('@/timelapse/leftover');
      setLeft(findLeftover());
    }, LOOK_DELAY_MS);
    return () => clearTimeout(id);
  }, [ready]);
  if (!left) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- as above
  const { LeftoverQuestion } = require('./LeftoverQuestion') as typeof import('./LeftoverQuestion');
  return <LeftoverQuestion left={left} onDone={() => setLeft(null)} />;
}
