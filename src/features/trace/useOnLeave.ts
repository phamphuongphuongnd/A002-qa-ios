/**
 * Runs `fn` when the screen loses focus (pushed over, popped, tab change) — and only then. The latest `fn` is kept in a
 * ref so a new callback identity (every re-render) never re-runs the focus effect: a dependency on an object that
 * changes per render made its cleanup fire on each render, which switched the torch off 50 ms after it went on (A13).
 */
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

export function useOnLeave(fn: () => void): void {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useFocusEffect(
    useCallback(
      () => () => {
        latest.current();
      },
      [],
    ),
  );
}
