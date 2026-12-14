import { useMemo, useSyncExternalStore } from 'react';

export type AppRoute =
  | { readonly name: 'welcome' }
  | { readonly name: 'timeline' }
  | { readonly name: 'act'; readonly actId: string }
  | { readonly name: 'desk' }
  | { readonly name: 'people' }
  | { readonly name: 'person'; readonly personId: string }
  | { readonly name: 'starmap' }
  | { readonly name: 'memorial' }
  | { readonly name: 'archive' };

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function parseHashRoute(hash: string): AppRoute {
  const withoutHash = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryIdx = withoutHash.indexOf('?');
  const pathOnly = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const trimmed = pathOnly.replace(/^\/+|\/+$/g, '');

  if (trimmed === '' || trimmed === 'timeline') {
    return { name: 'timeline' };
  }
  if (trimmed === 'welcome') {
    return { name: 'welcome' };
  }

  const parts = trimmed.split('/').filter(Boolean);
  const head = parts[0];
  const second = parts[1];

  switch (head) {
    case 'act':
      return second ? { name: 'act', actId: safeDecode(second) } : { name: 'timeline' };
    case 'desk':
    case 'inbox':
      return { name: 'desk' };
    case 'people':
      return second === 'stars' ? { name: 'starmap' } : { name: 'people' };
    case 'starmap':
      return { name: 'starmap' };
    case 'person':
      return second ? { name: 'person', personId: safeDecode(second) } : { name: 'timeline' };
    case 'memorial':
      return { name: 'memorial' };
    case 'archive':
      return { name: 'archive' };
    default:
      return { name: 'timeline' };
  }
}

export function formatRouteHash(route: AppRoute): string {
  switch (route.name) {
    case 'welcome':
      return '#/welcome';
    case 'timeline':
      return '#/timeline';
    case 'act':
      return `#/act/${encodeURIComponent(route.actId)}`;
    case 'desk':
      return '#/desk';
    case 'people':
      return '#/people';
    case 'person':
      return `#/person/${encodeURIComponent(route.personId)}`;
    case 'starmap':
      return '#/starmap';
    case 'memorial':
      return '#/memorial';
    case 'archive':
      return '#/archive';
  }
}

export function routeToSkyScene(route: AppRoute): string {
  if (route.name === 'act') return 'timeline';
  if (route.name === 'person') return 'people';
  return route.name;
}

export function navigateTo(hashPath: string): void {
  if (typeof window === 'undefined') return;
  const normalized = hashPath.startsWith('#')
    ? hashPath
    : `#${hashPath.startsWith('/') ? hashPath : `/${hashPath}`}`;
  if (window.location.hash !== normalized) {
    window.location.hash = normalized;
  }
}

function subscribeHash(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener('hashchange', onStoreChange);
  window.addEventListener('popstate', onStoreChange);
  return () => {
    window.removeEventListener('hashchange', onStoreChange);
    window.removeEventListener('popstate', onStoreChange);
  };
}

function getHashSnapshot(): string {
  return typeof window !== 'undefined' ? window.location.hash : '';
}

function getServerHashSnapshot(): string {
  return '';
}

export function useHashRoute(): AppRoute {
  const hash = useSyncExternalStore(subscribeHash, getHashSnapshot, getServerHashSnapshot);
  return useMemo(() => parseHashRoute(hash), [hash]);
}
