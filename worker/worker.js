const INTERVALS = new Set(["15m", "1h", "4h", "1d", "1w"]);
const PLANS = {
  short: { label: "کوتاه‌مدت", frames: ["15m", "1h"], depth: "تحلیل کوتاه‌مدت بر اساس روند، EMA، RSI، MACD و نوسان." },
  medium: { label: "میان‌مدت", frames: ["4h", "1d"], depth: "تحلیل میان‌مدت با ساختار روند و هم‌جهتی تایم‌فریم‌ها." },
  long: { label: "بلندمدت", frames: ["1d", "1w"], depth: "تحلیل بلندمدت با تأکید بر روند اصلی و سطوح مهم." },
  smart: { label: "هوشمند ترکیبی", frames: ["15m", "1h", "4h", "1d", "1w"], depth: "تحلیل ترکیبی چندتایم‌فریمی؛ فقط داده‌های ارائه‌شده را بررسی کن و نبود داده نقدینگی/دفتر سفارش را صریح بگو." },
  vip: { label: "فوق‌حرفه‌ای VIP", frames: ["15m", "1h", "4h", "1d", "1w"], depth: "گزارش عمیق چندتایم‌فریمی شامل سناریوها، نقاط ابطال، ریسک و چک‌لیست پایش؛ بدون ادعای قطعیت." }
};
const json = (data, status = 200, origin = "*") => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": origin,
    "access-control-allow-methods": "POST, OPTIONS, GET", "access-control-allow-headers": "content-type, authorization",
    "cache-control": "no-store", "vary": "Origin" }
});
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "";
    const corsOrigin = origin === allowed ? origin : "null";
    if (request.method === "OPTIONS") {
      if (!allowed || origin !== allowed) return new Response(null, { status: 403 });
      return new Response(null, { headers: { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS, GET", "access-control-allow-headers": "content-type, authorization", "access-control-max-age": "86400", "vary": "Origin" } });
    }
    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") return json({ ok: true, service: "NemoDa AI API" }, 200, corsOrigin);
    if (url.pathname !== "/api/analyze" || request.method !== "POST") return json({ error: "Not found" }, 404, corsOrigin);
    if (!allowed || origin !== allowed) return json({ error: "Origin not allowed" }, 403, corsOrigin);
    if (!env.APP_API_TOKEN || request.headers.get("Authorization") !== `Bearer ${env.APP_API_TOKEN}`) return json({ error: "Unauthorized" }, 401, corsOrigin);
    if (!env.AI_API_KEY) return json({ error: "AI_API_KEY در تنظیمات سرور ثبت نشده است." }, 503, corsOrigin);
    let body;
    try { body = await request.json(); } catch { return json({ error: "درخواست JSON معتبر نیست." }, 400, corsOrigin); }
    const symbol = String(body.symbol || "").toUpperCase();
    const interval = String(body.interval || "1h");
    const planKey = String(body.plan || "");
    if (!/^[A-Z0-9]{5,20}$/.test(symbol)) return json({ error: "نماد نامعتبر است." }, 400, corsOrigin);
    if (!INTERVALS.has(interval)) return json({ error: "تایم‌فریم پشتیبانی نمی‌شود." }, 400, corsOrigin);
    const plan = PLANS[planKey];
    if (!plan) return json({ error: "پلن نامعتبر است." }, 400, corsOrigin);
    if (!plan.frames.includes(interval) && !["smart", "vip"].includes(planKey)) return json({ error: "این تایم‌فریم در پلن انتخابی نیست." }, 403, corsOrigin);
    try {
      const marketUrl = new URL("https://api.binance.com/api/v3/klines");
      marketUrl.search = new URLSearchParams({ symbol, interval, limit: "160" }).toString();
      const marketResponse = await fetch(marketUrl, { headers: { "accept": "application/json" } });
      if (!marketResponse.ok) return json({ error: "دریافت داده بازار از Binance ناموفق بود." }, 502, corsOrigin);
      const raw = await marketResponse.json();
      if (!Array.isArray(raw) || raw.length < 60) return json({ error: "داده تاریخی کافی برای تحلیل موجود نیست." }, 422, corsOrigin);
      const candles = raw.map(k => ({ time: new Date(k[0]).toISOString(), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
      const market = { symbol, interval, candles };
      const prompt = `با استفاده از داده کندل زیر یک تحلیل فارسی، محتاطانه و ساختاریافته تهیه کن. پلن: ${plan.label}. عمق مورد انتظار: ${plan.depth}
قواعد: هیچ احتمال عددی، نرخ موفقیت یا بک‌تست ساختگی نساز. اگر شواهد برای برآورد احتمال کالیبره‌شده وجود ندارد، probability را null بگذار و توضیح بده. داده Open Interest، Funding، لیکوییدیشن و دفتر سفارش در اختیار تو نیست؛ وانمود نکن آن‌ها را دیده‌ای. قیمت ورود/حدضرر/اهداف را فقط به‌صورت محدوده سناریویی و با توضیح فرض‌ها ارائه کن. اگر شرایط مبهم است، نتیجه «بدون سیگنال» بده. خروجی فقط JSON معتبر با کلیدهای bias, confidence_note, probability_up, probability_down, trend, support, resistance, entry_scenario, stop_loss_scenario, take_profit_scenarios, invalidation, reasons, risks, missing_data, disclaimer باشد. مقادیر probability_up و probability_down باید null باشند مگر اینکه داده کالیبراسیون معتبر در ورودی وجود داشته باشد.
داده بازار: ${JSON.stringify(market)}`;
      const aiResponse = await fetch((env.AI_BASE_URL || "https://api.openai.com/v1") + "/chat/completions", {
        method: "POST",
        headers: { "authorization": `Bearer ${env.AI_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({ model: env.AI_MODEL || "gpt-4.1-mini", temperature: 0.2,
          messages: [{ role: "system", content: "تو دستیار تحلیل تکنیکال محتاط هستی. داده را جعل نکن و عدم قطعیت را شفاف بیان کن." }, { role: "user", content: prompt }] })
      });
      if (!aiResponse.ok) {
        const detail = await aiResponse.text();
        return json({ error: "سرویس هوش مصنوعی پاسخ موفق نداد.", provider_status: aiResponse.status, detail: detail.slice(0, 500) }, 502, corsOrigin);
      }
      const result = await aiResponse.json();
      const content = result.choices?.[0]?.message?.content;
      if (!content) return json({ error: "پاسخ مدل خالی بود." }, 502, corsOrigin);
      return json({ ok: true, plan: planKey, symbol, interval, analysis: content, generated_at: new Date().toISOString(),
        note: "این تحلیل احتمالاتی و غیرقطعی است؛ احتمال عددی تا زمان کالیبراسیون مستقل نمایش داده نمی‌شود." }, 200, corsOrigin);
    } catch (error) {
      return json({ error: "خطای داخلی در تولید تحلیل.", detail: String(error).slice(0, 300) }, 500, corsOrigin);
    }
  }
};
