const SECURITY_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, max-age=0",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "vary": "Origin"
};
function json(data, status = 200, origin = "") {
  const headers = new Headers(SECURITY_HEADERS);
  if (origin) headers.set("access-control-allow-origin", origin);
  return new Response(JSON.stringify(data), { status, headers });
}
function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || "")
    .split(",").map(x => x.trim()).filter(Boolean);
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const permittedOrigin = origin && allowedOrigins(env).includes(origin) ? origin : "";
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      if (!permittedOrigin) return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": permittedOrigin,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "600",
        "vary": "Origin",
        "cache-control": "no-store"
      }});
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "NemoDa API", analysis_enabled: false }, 200, permittedOrigin);
    }
    if (url.pathname === "/api/analyze" && request.method === "POST") {
      // Fail closed until D1-backed login, server-side subscription checks,
      // durable rate limits, and payment verification have been implemented.
      return json({
        error: "سرویس تحلیل عمومی هنوز فعال نشده است.",
        code: "COMMERCE_SECURITY_NOT_READY"
      }, 503, permittedOrigin);
    }
    return json({ error: "Not found" }, 404, permittedOrigin);
  }
};
