// Yonetim paneli API'si. Sadece ADMIN_EMAIL hesabiyla giris yapmis kisi kullanabilir.
import { adminEmail, json, isAdmin, hashPassword, normEmail, today } from "../../_lib.js";

const DAY = 86400e3;

export async function onRequest({ request, env, params }) {
  if (!(await isAdmin(env, request))) return json({ error: "Panel için yönetici hesabıyla giriş yap." }, 401);

  const path = (params.path || []).join("/");
  const method = request.method;

  if (path === "members" && method === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT m.email, m.status, m.terms_accepted_at, m.expires_at, m.device_limit, m.daily_limit, m.note, m.disabled, m.created_at,
        (SELECT COUNT(*) FROM devices d WHERE d.email = m.email) AS devices,
        (SELECT MAX(last_seen) FROM devices d WHERE d.email = m.email) AS last_seen,
        (SELECT count FROM usage u WHERE u.email = m.email AND u.day = ?) AS used_today
       FROM members m ORDER BY m.created_at DESC`).bind(today()).all();
    return json({ members: results, now: Date.now(), admin: adminEmail(env) });
  }

  let b = {};
  if (method !== "GET" && method !== "DELETE") { try { b = await request.json(); } catch { return json({ error: "Geçersiz istek." }, 400); } }

  if (path === "members" && method === "POST") {
    const email = normEmail(b.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "E-posta geçersiz." }, 400);
    if (String(b.password || "").length < 6) return json({ error: "Şifre en az 6 karakter olmalı." }, 400);
    const exists = await env.DB.prepare("SELECT 1 FROM members WHERE email = ?").bind(email).first();
    if (exists) return json({ error: "Bu e-posta zaten kayıtlı." }, 409);
    const { hash, salt } = await hashPassword(String(b.password));
    const days = Math.max(1, Math.min(3650, parseInt(b.days) || 30));
    await env.DB.prepare(
      "INSERT INTO members (email, pass_hash, pass_salt, expires_at, device_limit, daily_limit, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(email, hash, salt, Date.now() + days * DAY, clampInt(b.device_limit, 1, 5, 2), clampInt(b.daily_limit, 1, 1000, 60), String(b.note || "").slice(0, 200), Date.now()).run();
    return json({ ok: true });
  }

  if (path === "members" && method === "PATCH") {
    const email = normEmail(b.email);
    if (email === adminEmail(env) && (b.disabled || b.add_days < 0)) return json({ error: "Yönetici hesabı kapatılamaz." }, 400);
    const m = await env.DB.prepare("SELECT * FROM members WHERE email = ?").bind(email).first();
    if (!m) return json({ error: "Üye bulunamadı." }, 404);
    const q = [];
    if (b.add_days) {
      const base = Math.max(Date.now(), m.expires_at);
      q.push(env.DB.prepare("UPDATE members SET expires_at = ? WHERE email = ?").bind(base + clampInt(b.add_days, -3650, 3650, 0) * DAY, email));
    }
    if (b.password) {
      if (String(b.password).length < 6) return json({ error: "Şifre en az 6 karakter olmalı." }, 400);
      const { hash, salt } = await hashPassword(String(b.password));
      q.push(env.DB.prepare("UPDATE members SET pass_hash = ?, pass_salt = ? WHERE email = ?").bind(hash, salt, email));
      q.push(env.DB.prepare("DELETE FROM sessions WHERE email = ?").bind(email));
    }
    if (b.device_limit != null) q.push(env.DB.prepare("UPDATE members SET device_limit = ? WHERE email = ?").bind(clampInt(b.device_limit, 1, 5, 1), email));
    if (b.daily_limit != null) q.push(env.DB.prepare("UPDATE members SET daily_limit = ? WHERE email = ?").bind(clampInt(b.daily_limit, 1, 1000, 60), email));
    if (b.note != null) q.push(env.DB.prepare("UPDATE members SET note = ? WHERE email = ?").bind(String(b.note).slice(0, 200), email));
    if (b.disabled != null) {
      q.push(env.DB.prepare("UPDATE members SET disabled = ? WHERE email = ?").bind(b.disabled ? 1 : 0, email));
      if (b.disabled) q.push(env.DB.prepare("DELETE FROM sessions WHERE email = ?").bind(email));
    }
    if (b.reset_devices) {
      q.push(env.DB.prepare("DELETE FROM devices WHERE email = ?").bind(email));
      q.push(env.DB.prepare("DELETE FROM sessions WHERE email = ?").bind(email));
    }
    if (q.length) await env.DB.batch(q);
    return json({ ok: true });
  }

  if (path === "approve" && method === "POST") {
    const email = normEmail(b.email);
    const days = clampInt(b.days, 1, 3650, 30);
    const r = await env.DB.prepare("UPDATE members SET status = 'active', disabled = 0, expires_at = ? WHERE email = ? AND status = 'pending'")
      .bind(Date.now() + days * DAY, email).run();
    if (!r.meta.changes) return json({ error: "Bekleyen kayıt bulunamadı." }, 404);
    return json({ ok: true });
  }

  if (path === "reject" && method === "POST") {
    const email = normEmail(b.email);
    await env.DB.prepare("DELETE FROM members WHERE email = ? AND status = 'pending'").bind(email).run();
    return json({ ok: true });
  }

  if (path === "members" && method === "DELETE") {
    const email = normEmail(new URL(request.url).searchParams.get("email"));
    if (email === adminEmail(env)) return json({ error: "Yönetici hesabı silinemez." }, 400);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM sessions WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM devices WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM usage WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM hand WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM jobs WHERE email = ?").bind(email),
      env.DB.prepare("DELETE FROM members WHERE email = ?").bind(email),
    ]);
    return json({ ok: true });
  }

  if (path === "jobs" && method === "GET") {
    const u = new URL(request.url);
    const email = normEmail(u.searchParams.get("email") || "");
    const limit = clampInt(u.searchParams.get("limit"), 1, 500, 200);
    const q = email
      ? env.DB.prepare("SELECT email, at, mode, name, pages FROM jobs WHERE email = ? ORDER BY at DESC LIMIT ?").bind(email, limit)
      : env.DB.prepare("SELECT email, at, mode, name, pages FROM jobs ORDER BY at DESC LIMIT ?").bind(limit);
    const { results } = await q.all();
    return json({ jobs: results });
  }

  if (path === "test" && method === "GET") {
    const key = (env.GEMINI_API_KEY || "").trim();
    if (!key) return json({ ok: false, message: "GEMINI_API_KEY Cloudflare'de yok." });
    const t0 = Date.now();
    try {
      const r = await fetch((env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta/") + "models/gemini-2.5-flash:generateContent", {
        method: "POST", signal: AbortSignal.timeout(20000),
        headers: { "x-goog-api-key": key, "content-type": "application/json" },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Sadece Merhaba yaz." }] }], generationConfig: { maxOutputTokens: 50, thinkingConfig: { thinkingBudget: 0 } } }),
      });
      const txt = await r.text();
      return json({ ok: r.ok, status: r.status, ms: Date.now() - t0, message: r.ok ? "Gemini çalışıyor." : txt.slice(0, 300) });
    } catch (e) { return json({ ok: false, message: String(e && e.message || e) }); }
  }

  return json({ error: "Bulunamadı." }, 404);
}

function clampInt(v, lo, hi, d) { const n = parseInt(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; }
