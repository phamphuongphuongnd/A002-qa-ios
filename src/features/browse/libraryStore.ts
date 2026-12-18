/**
 * S-02 search text: kept while the app runs (leaving the tab, opening a design, the Filters sheet's "Clear all"),
 * NOT saved — product.md §3.2 keeps only the filter across restarts (settings `libraryFilter`).
 */
import { useSyncExternalStore } from 'react';

let query = '';
const listeners = new Set<() => void>();

export function getQuery(): string {
  return query;
}

export function setQuery(next: string): void {
  if (next === query) return;
  query = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useQuery(): string {
  return useSyncExternalStore(subscribe, getQuery, getQuery);
}
