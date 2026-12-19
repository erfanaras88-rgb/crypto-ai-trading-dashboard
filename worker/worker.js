const SECURITY_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store, max-age=0",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "no-referrer",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  "vary": "Origin"
};

function json(data, status = 200, origin = "") {
  const headers = new Headers(SECURITY_HEADERS);
  if (origin) headers.set("access-control-allow-origin", origin);
  return new Response(JSON.stringify(data), { status, headers });
}

function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || "")
    .split(",")
    .map(value => value.trim())
    .filter(value => {
      if (!value || value === "*") return false;
      try {
        const parsed = new URL(value);
        return parsed.origin === value && parsed.protocol === "https:";
      } catch {
        return false;
      }
    });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const permittedOrigins = allowedOrigins(env);
    const permittedOrigin = origin && permittedOrigins.includes(origin) ? origin : "";
    const url = new URL(request.url);

    // Reject cross-origin browser requests unless the exact HTTPS origin is allowlisted.
    // Requests without an Origin header may still reach public, non-sensitive endpoints.
    if (origin && !permittedOrigin) {
      return json({ error: "Origin مجاز نیست." }, 403);
    }

    if (request.method === "OPTIONS") {
      if (!permittedOrigin) return json({ error: "CORS preflight مجاز نیست." }, 403);
      return new Response(null, {
        status: 204,
        headers: {
          ...Object.fromEntries(new Headers(SECURITY_HEADERS)),
          "access-control-allow-origin": permittedOrigin,
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "600",
          "vary": "Origin"
        }
      });
    }

    if (url.pathname === "/health") {
      if (request.method !== "GET") {
        return json({ error: "Method not allowed" }, 405, permittedOrigin);
      }
      return json({ ok: true, service: "NemoDa API", analysis_enabled: false }, 200, permittedOrigin);
    }

    if (url.pathname === "/api/analyze") {
      if (request.method !== "POST") {
        return json({ error: "Method not allowed" }, 405, permittedOrigin);
      }
      // Analysis intentionally remains disabled until authentication, server-side
      // subscription checks, durable rate limits, and payment verification are live.
      return json({
        error: "سرویس تحلیل عمومی هنوز فعال نشده است.",
        code: "COMMERCE_SECURITY_NOT_READY"
      }, 503, permittedOrigin);
    }

    return json({ error: "Not found" }, 404, permittedOrigin);
  }
};
