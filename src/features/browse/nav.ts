/** Links of the browse screens, all built from `routes` (src/routes.ts). */
import { router, type Href } from 'expo-router';

import { routes, type DesignRef } from '@/routes';

import { USER_DESIGN_PREFIX } from './model';

/** S-04b My design detail: /pattern/user:<id> (the /pattern/[id] route shows S-04 or S-04b). */
export const myDesignHref = (id: number): Href => routes.pattern(`${USER_DESIGN_PREFIX}${id}`);

export const catalogRef = (id: string): DesignRef => `catalog:${id}`;
export const userRef = (id: number): DesignRef => `user:${id}`;

/** A second push within this time is dropped (double tap on a card opened the detail twice — Back went in circles). */
export const PUSH_GUARD_MS = 600;
let lastPush = -Infinity;

/** `router.push` that ignores a repeat tap: every browse link goes through it. */
export function push(href: Href, now = Date.now()): boolean {
  if (now - lastPush < PUSH_GUARD_MS) return false;
  lastPush = now;
  router.push(href);
  return true;
}

/** Tests only. */
export function resetPushGuard() {
  lastPush = -Infinity;
}
