// Kalem Cevap: sayfanin istegini Google Gemini'ye gonderir ve cevabi akis halinde geri yollar.
// Cloudflare ortam degiskenleri: GEMINI_API_KEY (zorunlu, gizli), MODEL (istege bagli).
import { currentUser, today } from "../_lib.js";

const GOOGLE = "https://generativelanguage.googleapis.com/v1beta/";
let API = GOOGLE;
// Hizli ve ucuz: normal sorular. Guclu: "Detayli" ve "Cok uzun" cevaplar.
const FAST = ["gemini-2.5-flash", "gemini-flash-latest", "gemini-3-flash-preview", "gemini-2.5-flash-lite", "gemini-flash-lite-latest"];
const STRONG = ["gemini-2.5-pro", "gemini-pro-latest", ...FAST];
let chosen = { default: null, complex: null };

function thinking(model, tier) {
  if (/lite/.test(model)) return /2\.5/.test(model) ? { thinkingBudget: 0 } : null;
  // normal sorularda kısa düşünme: belirgin şekilde hızlı. "Detaylı" ve "Çok uzun" cevaplarda uzun düşünme.
  if (/2\.5/.test(model)) return { thinkingBudget: /pro/.test(model) ? 4096 : tier === "complex" ? 3072 : 512 };
  return { thinkingLevel: tier === "complex" ? "high" : "low" };
}

async function callGemini(key, model, parts, tier, think = true) {
  const gc = { maxOutputTokens: 24000, responseMimeType: "application/json", temperature: /2\.5/.test(model) ? 0.3 : undefined };
  const t = think && thinking(model, tier);
  if (t) gc.thinkingConfig = t;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const res = await fetch(API + "models/" + encodeURIComponent(model) + ":streamGenerateContent?alt=sse", {
      method: "POST", signal: ctl.signal,
      headers: { "x-goog-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: gc }),
    });
    if (res.status === 400 && gc.thinkingConfig) {
      const txt = await res.text();
      if (/thinking/i.test(txt)) { clearTimeout(timer); return callGemini(key, model, parts, tier, false); }
      return new Response(txt, { status: 400 });
    }
    return res;
  } finally { clearTimeout(timer); }
}

// Sirayla modelleri dene. Mesgul (503), kota (429), yok (404), hata (500) ya da yavas: siradaki.
async function startGemini(env, key, parts, tier) {
  const list = tier === "complex" ? STRONG : FAST;
  const order = [...new Set([env.MODEL, chosen[tier], ...list].filter(Boolean))].slice(0, 5);
  let res = null, lastErr = null;
  for (const m of order) {
    try { res = await callGemini(key, m, parts, tier); }
    catch (e) { lastErr = e; res = null; if (m === chosen[tier]) chosen[tier] = null; continue; }
    if (res.ok) { chosen[tier] = m; return res; }
    if (![404, 429, 500, 503].includes(res.status)) break;
    if (m === chosen[tier]) chosen[tier] = null;
  }
  if (!res && lastErr) throw new Error("Gemini zamanında cevap vermedi. Tekrar dene.");
  return res;
}

export async function onRequestPost({ request, env }) {
  API = env.GEMINI_API_BASE || GOOGLE; // sadece yerel test icin
  const u = await currentUser(env, request);
  if (!u) return new Response("Giriş gerekli.", { status: 401 });
  if (u.blocked) return new Response(u.blocked === "expired" ? "Üyeliğin bitti." : "Hesap kapalı.", { status: 403 });

  const key = (env.GEMINI_API_KEY || "").trim();
  if (!key) return new Response("GEMINI_API_KEY sunucuda yok.", { status: 500 });

  let body;
  try { body = await request.json(); } catch { return new Response("Bad request.", { status: 400 }); }
  const prompt = typeof body.prompt === "string" ? body.prompt.slice(0, 260000) : "";
  if (!prompt) return new Response("Empty prompt.", { status: 400 });
  const images = Array.isArray(body.images) ? body.images.slice(0, 10) : [];
  const tier = body.tier === "complex" ? "complex" : "default";

  // Gunluk kullanim siniri
  const row = await env.DB.prepare(
    "INSERT INTO usage (email, day, count) VALUES (?, ?, 1) ON CONFLICT(email, day) DO UPDATE SET count = count + 1 RETURNING count"
  ).bind(u.email, today()).first();
  const refund = () => env.DB.prepare("UPDATE usage SET count = MAX(0, count - 1) WHERE email = ? AND day = ?").bind(u.email, today()).run().catch(() => {});
  if (row && row.count > u.daily_limit) {
    await refund();
    return new Response(JSON.stringify({ error: "quota", message: "Bugünkü kullanım hakkın doldu. Yarın tekrar dene." }), { status: 429, headers: { "content-type": "application/json" } });
  }

  // İşlem geçmişi: her dosya için bir kez (sayfa ilk isteği gönderirken "job" ekler)
  const job = body.job && typeof body.job === "object" ? body.job : null;
  if (job) {
    const mode = ["ans", "check", "quiz"].includes(job.mode) ? job.mode : "ans";
    await env.DB.prepare("INSERT INTO jobs (email, at, mode, name, pages) VALUES (?, ?, ?, ?, ?)")
      .bind(u.email, Date.now(), mode, String(job.name || "").slice(0, 120), Math.max(0, Math.min(500, parseInt(job.pages) || 0))).run().catch(() => {});
  }

  const parts = [
    ...images.filter(s => typeof s === "string").map(data => ({ inline_data: { mime_type: "image/jpeg", data } })),
    { text: prompt + "\n\nYanıtın sadece JSON olsun. Başka metin yazma." },
  ];

  const te = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const send = (obj) => ctl.enqueue(te.encode("data: " + JSON.stringify(obj) + "\n\n"));
      const fail = (type, message) => { send({ type: "error", error: { type, message } }); ctl.close(); };
      ctl.enqueue(te.encode(": start\n\n"));
      const ping = setInterval(() => { try { ctl.enqueue(te.encode(": ping\n\n")); } catch {} }, 5000);
      let upstream;
      try { upstream = await startGemini(env, key, parts, tier); }
      catch (e) { clearInterval(ping); await refund(); return fail("api_error", String(e && e.message || e)); }
      if (!upstream.ok) {
        clearInterval(ping);
        await refund();
        const text = (await upstream.text()).slice(0, 500);
        return fail(upstream.status === 429 ? "overloaded_error" : "api_error", upstream.status + " " + text);
      }
      const dec = new TextDecoder();
      let buf = "";
      const handle = (line) => {
        line = line.trim();
        if (!line.startsWith("data:")) return;
        let ev; try { ev = JSON.parse(line.slice(5)); } catch { return; }
        if (ev.error) { send({ type: "error", error: { type: ev.error.status === "RESOURCE_EXHAUSTED" ? "overloaded_error" : "api_error", message: ev.error.message } }); return; }
        const c = ev.candidates && ev.candidates[0];
        if (!c) { if (ev.promptFeedback && ev.promptFeedback.blockReason) send({ type: "message_delta", delta: { stop_reason: "refusal" } }); return; }
        const text = ((c.content && c.content.parts) || []).filter(p => !p.thought).map(p => p.text || "").join("");
        if (text) send({ type: "content_block_delta", delta: { type: "text_delta", text } });
        if (c.finishReason) {
          const r = c.finishReason === "MAX_TOKENS" ? "max_tokens" : /SAFETY|PROHIBITED|BLOCK/.test(c.finishReason) ? "refusal" : "end_turn";
          send({ type: "message_delta", delta: { stop_reason: r } });
        }
      };
      try {
        const reader = upstream.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf("\n")) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
        }
        if (buf) handle(buf);
      } catch (e) {
        send({ type: "error", error: { type: "api_error", message: String(e && e.message || e) } });
      }
      clearInterval(ping);
      ctl.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache" } });
}
