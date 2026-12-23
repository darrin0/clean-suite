const STRICT_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "manifest-src 'self'",
  "media-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const ALLOWED_ICONS = new Set([
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/logo-suite.png",
  "/icons/logo-ai.png",
  "/icons/logo-music.png",
  "/icons/logo-browser.png",
  "/icons/logo-tv.png",
]);
const BLOCKED_MEDIA_EXTENSIONS = /\.(?:png|jpe?g|gif|webp|svg|ico|bmp|avif|tiff?|heic|mp4|webm|mov|m4v|mp3|wav|ogg|pdf)$/i;

function applyHeaders(headers) {
  headers.set("Content-Security-Policy", STRICT_CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return headers;
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const pathname = url.pathname;

      if (pathname === "/favicon.ico") {
        return new Response(null, { status: 204, headers: applyHeaders(new Headers()) });
      }

      const isAllowedIcon = ALLOWED_ICONS.has(pathname);
      if (BLOCKED_MEDIA_EXTENSIONS.test(pathname) && !isAllowedIcon) {
        return new Response("Images and media are blocked in Clean Studio.", {
          status: 403,
          headers: applyHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8" })),
        });
      }

      const assetRes = await env.ASSETS.fetch(request);
      const headers = applyHeaders(new Headers(assetRes.headers));
      const ct = (headers.get("Content-Type") || "").toLowerCase();
      if ((ct.startsWith("image/") && !isAllowedIcon) || ct.startsWith("video/") || ct.startsWith("audio/")) {
        return new Response("Images and media are blocked in Clean Studio.", {
          status: 403,
          headers: applyHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8" })),
        });
      }

      return new Response(assetRes.body, {
        status: assetRes.status,
        statusText: assetRes.statusText,
        headers,
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "clean-suite worker error",
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return new Response("Internal server error", {
        status: 500,
        headers: applyHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8" })),
      });
    }
  },
};
