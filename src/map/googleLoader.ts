// Carregador oficial (bootstrap dinâmico) da Google Maps JavaScript API.
import { GOOGLE_KEY } from '../config/city';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google: any;
    gm_authFailure?: () => void;
  }
}

let booted = false;
const authListeners = new Set<() => void>();

export function onGoogleAuthFailure(fn: () => void) {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
}

function boot() {
  if (booted) return;
  booted = true;
  window.gm_authFailure = () => authListeners.forEach((f) => f());
  const g: Record<string, string> = { key: GOOGLE_KEY, v: 'beta', language: 'pt-BR', region: 'BR' };
  const w = window as any;
  const maps = ((w.google ??= {}).maps ??= {});
  const libs = new Set<string>();
  let loading: Promise<void> | null = null;
  const load = () =>
    (loading ??= new Promise<void>((resolve, reject) => {
      const params = new URLSearchParams();
      params.set('libraries', [...libs].join(','));
      for (const k in g) params.set(k, g[k]);
      params.set('callback', 'google.maps.__ib__');
      maps.__ib__ = resolve;
      const s = document.createElement('script');
      s.src = `https://maps.googleapis.com/maps/api/js?${params}`;
      s.onerror = () => reject(new Error('Google Maps JavaScript API não carregou.'));
      document.head.append(s);
    }));
  maps.importLibrary = (name: string, ...rest: unknown[]) => {
    libs.add(name);
    return load().then(() => maps.importLibrary(name, ...rest));
  };
}

export async function importGoogle<T = any>(name: string): Promise<T> {
  boot();
  return window.google.maps.importLibrary(name);
}
