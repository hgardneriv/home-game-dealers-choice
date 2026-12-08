/**
 * Optional Capacitor bridge. On the web these are no-ops so the same
 * bundle keeps working in the browser. No plugin imports — the iPhone
 * shell sets `window.Capacitor` when the page is inside WKWebView.
 */

export function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  return cap?.isNativePlatform?.() === true;
}

/**
 * Leave an in-app page (game-over, etc.) and land on `path`.
 * Next.js `<Link href="/">` is a client-side soft nav — on the iPhone
 * WKWebView that often does nothing. A full assign always unloads the page.
 */
export function leaveToAppHome(path = '/'): void {
  if (typeof window === 'undefined') return;
  window.location.assign(path);
}
