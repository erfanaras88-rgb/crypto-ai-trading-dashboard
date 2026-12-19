const INTERVALS = new Set(["15m", "1h", "4h", "1d", "1w"]);
const PLANS = {
  short: { label: "کوتاه‌مدت", frames: ["15m", "1h"], depth: "تحلیل کوتاه‌مدت بر اساس روند، EMA، RSI، MACD و نوسان." },
  medium: { label: "میان‌مدت", frames: ["4h", "1d"], depth: "تحلیل میان‌مدت با ساختار روند و هم‌جهتی تایم‌فریم‌ها." },
  long: { label: "بلندمدت", frames: ["1d", "1w"], depth: "تحلیل بلندمدت با تأکید بر روند اصلی و سطوح مهم." },
  smart: { label: "هوشمند ترکیبی", frames: ["15m", "1h", "4h", "1d", "1w"], depth: "تحلیل ترکیبی چندتایم‌فریمی؛ فقط داده‌های ارائه‌شده را بررسی کن و نبود داده نقدینگی/دفتر سفارش را صریح بگو." },
  vip: { label: "فوق‌حرفه‌ای VIP", frames: ["15m", "1h", "4h", "1d", "1w"], depth: "گزارش عمیق چندتایم‌فریمی شامل سناریوها، نقاط ابطال، ریسک و چک‌لیست پایش؛ بدون ادعای قطعیت." }
};
const MAX_BODY_BYTES = 4096;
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
    const allowed = allowedOrigins(env);
    const permittedOrigin = origin && allowed.includes(origin) ? origin : "";
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      if (!permittedOrigin) return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": permittedOrigin,
        "access-control-allow-methods": "POST, OPTIONS, GET",
        "access-control-allow-headers": "content-type, authorization",
        "access-control-max-age": "600",
        "vary": "Origin",
        "cache-control": "no-store"
      }});
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "NemoDa AI API" }, 200, permittedOrigin);
    }
    if (url.pathname !== "/api/analyze" || request.method !== "POST") {
      return json({ error: "Not found" }, 404, permittedOrigin);
    }
    if (!permittedOrigin) return json({ error: "Origin not allowed" }, 403);
    if (!env.APP_API_TOKEN || request.headers.get("Authorization") !== `Bearer ${env.APP_API_TOKEN}`) {
      return json({ error: "Unauthorized" }, 401, permittedOrigin);
    }
    if (!env.AI_API_KEY) return json({ error: "سرویس هوش مصنوعی هنوز پیکربندی نشده است." }, 503, permittedOrigin);
    if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
      return json({ error: "Content-Type باید application/json باشد." }, 415, permittedOrigin);
    }
    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > MAX_BODY_BYTES) return json({ error: "حجم درخواست بیش از حد مجاز است." }, 413, permittedOrigin);

    let body;
    try {
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
        return json({ error: "حجم درخواست بیش از حد مجاز است." }, 413, permittedOrigin);
      }
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "درخواست JSON معتبر نیست." }, 400, permittedOrigin);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "ساختار درخواست معتبر نیست." }, 400, permittedOrigin);
    }

    const symbol = String(body.symbol || "").toUpperCase();
    const interval = String(body.interval || "1h");
    const planKey = String(body.plan || "");
    if (!/^[A-Z0-9]{5,20}$/.test(symbol)) return json({ error: "نماد نامعتبر است." }, 400, permittedOrigin);
    if (!INTERVALS.has(interval)) return json({ error: "تایم‌فریم پشتیبانی نمی‌شود." }, 400, permittedOrigin);
    const plan = PLANS[planKey];
    if (!plan) return json({ error: "پلن نامعتبر است." }, 400, permittedOrigin);
    if (!plan.frames.includes(interval)) return json({ error: "این تایم‌فریم در پلن انتخابی نیست." }, 403, permittedOrigin);

    try {
      const marketUrl = new URL("https://api.binance.com/api/v3/klines");
      marketUrl.search = new URLSearchParams({ symbol, interval, limit: "160" }).toString();
      const marketResponse = await fetch(marketUrl, {
        headers: { "accept": "application/json" },
        signal: AbortSignal.timeout(10000)
      });
      if (!marketResponse.ok) return json({ error: "دریافت داده بازار ناموفق بود." }, 502, permittedOrigin);
      const raw = await marketResponse.json();
      if (!Array.isArray(raw) || raw.length < 60) return json({ error: "داده تاریخی کافی برای تحلیل موجود نیست." }, 422, permittedOrigin);
      const candles = raw.map(k => ({
        time: new Date(k[0]).toISOString(), open: Number(k[1]), high: Number(k[2]),
        low: Number(k[3]), close: Number(k[4]), volume: Number(k[5])
      }));
      if (candles.some(c => !Number.isFinite(c.open) || !Number.isFinite(c.high) ||
        !Number.isFinite(c.low) || !Number.isFinite(c.close) || !Number.isFinite(c.volume))) {
        return json({ error: "داده بازار نامعتبر دریافت شد." }, 502, permittedOrigin);
      }
      const market = { symbol, interval, candles };
      const prompt = `با استفاده از داده کندل زیر یک تحلیل فارسی، محتاطانه و ساختاریافته تهیه کن. پلن: ${plan.label}. عمق مورد انتظار: ${plan.depth}
قواعد: هیچ احتمال عددی، نرخ موفقیت یا بک‌تست ساختگی نساز. اگر شواهد برای برآورد احتمال کالیبره‌شده وجود ندارد، probability را null بگذار و توضیح بده. داده Open Interest، Funding، لیکوییدیشن و دفتر سفارش در اختیار تو نیست؛ وانمود نکن آن‌ها را دیده‌ای. قیمت ورود/حدضرر/اهداف را فقط به‌صورت محدوده سناریویی و با توضیح فرض‌ها ارائه کن. اگر شرایط مبهم است، نتیجه «بدون سیگنال» بده. خروجی فقط JSON معتبر با کلیدهای bias, confidence_note, probability_up, probability_down, trend, support, resistance, entry_scenario, stop_loss_scenario, take_profit_scenarios, invalidation, reasons, risks, missing_data, disclaimer باشد. مقادیر probability_up و probability_down باید null باشند مگر اینکه داده کالیبراسیون معتبر در ورودی وجود داشته باشد.
داده بازار: ${JSON.stringify(market)}`;
      const base = String(env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
      if (!base.startsWith("https://")) return json({ error: "نشانی سرویس مدل باید HTTPS باشد." }, 500, permittedOrigin);
      const aiResponse = await fetch(base + "/chat/completions", {
        method: "POST",
        headers: { "authorization": `Bearer ${env.AI_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: env.AI_MODEL || "gpt-4.1-mini",
          temperature: 0.2,
          messages: [
            { role: "system", content: "تو دستیار تحلیل تکنیکال محتاط هستی. داده را جعل نکن و عدم قطعیت را شفاف بیان کن." },
            { role: "user", content: prompt }
          ]
        }),
        signal: AbortSignal.timeout(25000)
      });
      if (!aiResponse.ok) return json({ error: "سرویس هوش مصنوعی موقتاً پاسخ موفق نداد." }, 502, permittedOrigin);
      const result = await aiResponse.json();
      const analysis = result.choices?.[0]?.message?.content;
      if (typeof analysis !== "string" || !analysis.trim()) {
        return json({ error: "پاسخ مدل معتبر یا کامل نبود." }, 502, permittedOrigin);
      }
      return json({
        ok: true, plan: planKey, symbol, interval, analysis,
        generated_at: new Date().toISOString(),
        note: "این تحلیل احتمالاتی و غیرقطعی است؛ احتمال عددی تا زمان کالیبراسیون مستقل نمایش داده نمی‌شود."
      }, 200, permittedOrigin);
    } catch {
      return json({ error: "در ارتباط با سرویس تحلیل خطایی رخ داد؛ کمی بعد دوباره تلاش کنید." }, 502, permittedOrigin);
    }
  }
};
