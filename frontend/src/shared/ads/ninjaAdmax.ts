import { AD_ID } from './config';

declare global {
  interface Window {
    admaxads?: { admax_id: string; type: string }[];
    __admax_tag__?: unknown;
    __admax_render__?: unknown;
  }
}

let active: (() => void) | undefined;
let initialized = false;

/** Lifecycle based on the SPA sample linked by Ninja AdMax's official FAQ.
 * https://www.ninja.co.jp/admax/help/faq/13947/
 * Only initialize for a mounted page slot, never for input/filter updates.
 */
export function mountNinjaBanner(onFailure: () => void): () => void {
  active?.();
  // The SDK processes its queue only at initialization. The published SPA sample
  // clears these instances when moving to a different page with a new slot.
  if (initialized) {
    window.__admax_tag__ = undefined;
    window.__admax_render__ = undefined;
  }
  initialized = true;
  (window.admaxads = window.admaxads || []).push({ admax_id: AD_ID, type: 'banner' });
  const script = document.createElement('script');
  script.type = 'text/javascript';
  script.charset = 'utf-8';
  script.src = 'https://adm.shinobi.jp/st/t.js';
  script.async = true;
  let disposed = false;
  script.onload = () => {
    if (!disposed) window.admaxads = [];
  };
  script.onerror = () => {
    if (!disposed) onFailure();
  };
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    script.onload = null;
    script.onerror = null;
    script.remove();
    window.admaxads = [];
    if (active === dispose) active = undefined;
  };
  active = dispose;
  document.head.appendChild(script);
  return dispose;
}
