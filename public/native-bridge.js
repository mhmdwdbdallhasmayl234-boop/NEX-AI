/*
 * NEX AI Android bridge bootstrap.
 * The Android build bundles the UI locally, while API requests remain on the
 * existing Cloudflare Worker. This avoids loading the entire app as a remote
 * WebView page and keeps the current backend and D1 data intact.
 */
(() => {
  const API_ORIGIN = 'https://nex-robin-2026.mhmdwdbdallhasmayl234.workers.dev';
  window.NEX_NATIVE_BUILD = true;
  window.NEX_API_ORIGIN = API_ORIGIN;

  if (!window.Capacitor?.isNativePlatform?.()) return;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const originalUrl = input instanceof Request ? input.url : String(input);
    let parsed;
    try {
      parsed = new URL(originalUrl, window.location.href);
    } catch {
      return nativeFetch(input, init);
    }

    if (parsed.origin !== window.location.origin || !parsed.pathname.startsWith('/api/')) {
      return nativeFetch(input, init);
    }

    const target = new URL(parsed.pathname + parsed.search, API_ORIGIN).toString();
    if (input instanceof Request) {
      return nativeFetch(new Request(target, input), init);
    }
    return nativeFetch(target, init);
  };
})();
