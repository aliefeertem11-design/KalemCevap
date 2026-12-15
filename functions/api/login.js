import { adminEmail, json, hashPassword, safeEqual, normEmail, randomHex, sha256, sessionCookie, limited, bump, clearAttempts } from "../_lib.js";

// POST {email, password, deviceId, label}
export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = normEmail(b.email), password = String(b.password || "");
  const deviceId = String(b.deviceId || "").slice(0, 64), label = String(b.label || "").slice(0, 80);
  if (!email || !password || deviceId.length < 16) return json({ error: "bad_request" }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "x";
  // Okulda herkes ayni internetten girer: IP siniri genis, hesap siniri dar. Sadece hatali denemeler sayilir.
  if (await limited(env, "login:" + ip, 40) || await limited(env, "login:" + email, 8))
    return json({ error: "too_many", message: "Çok fazla hatalı deneme. 15 dakika sonra tekrar dene." }, 429);

  let m = await env.DB.prepare("SELECT * FROM members WHERE email = ?").bind(email).first();
  // Yonetici hesabi her zaman Cloudflare'deki ADMIN_PASSWORD ile acilir. Ilk giriste kendiliginden olusur,
  // sifre Cloudflare'de degisirse burada da guncellenir.
  const apw = String(env.ADMIN_PASSWORD || "").trim();
  if (email === adminEmail(env) && apw.length >= 8 && safeEqual(password.trim(), apw)) {
    const { hash, salt } = await hashPassword(apw);
    const far = Date.now() + 100 * 365 * 86400e3;
    await env.DB.prepare(
      `INSERT INTO members (email, pass_hash, pass_salt, expires_at, device_limit, daily_limit, note, status, created_at)
       VALUES (?, ?, ?, ?, 5, 1000, 'Yönetici', 'active', ?)
       ON CONFLICT(email) DO UPDATE SET pass_hash = excluded.pass_hash, pass_salt = excluded.pass_salt,
         expires_at = excluded.expires_at, status = 'active', disabled = 0`)
      .bind(email, hash, salt, far, Date.now()).run();
    m = await env.DB.prepare("SELECT * FROM members WHERE email = ?").bind(email).first();
  }
  const check = m ? await hashPassword(password, m.pass_salt) : await hashPassword(password);
  if (!m || !safeEqual(check.hash, m.pass_hash)) {
    await bump(env, "login:" + ip); await bump(env, "login:" + email);
    return json({ error: "wrong", message: "E-posta ya da şifre yanlış." }, 401);
  }
  if (m.status === "pending") return json({ error: "pending", message: "Kaydın alındı. Ödemen onaylanınca giriş yapabilirsin." }, 403);
  if (m.disabled) return json({ error: "disabled", message: "Bu hesap kapatılmış." }, 403);
  if (m.expires_at < Date.now()) return json({ error: "expired", message: "Üyeliğinin süresi dolmuş. Yenilemek için satıcıyla konuş." }, 403);

  const now = Date.now();
  const known = await env.DB.prepare("SELECT 1 FROM devices WHERE email = ? AND device_id = ?").bind(email, deviceId).first();
  if (!known) {
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM devices WHERE email = ?").bind(email).first();
    if (n >= m.device_limit)
      return json({ error: "device_limit", message: "Bu hesap " + m.device_limit + " cihazda açık. Yeni cihaz için satıcıdan cihaz sıfırlama iste." }, 403);
    await env.DB.prepare("INSERT INTO devices (email, device_id, label, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)")
      .bind(email, deviceId, label, now, now).run();
  }

  // Her cihazda tek oturum. Izinli cihazlar ayni anda acik kalabilir.
  const token = randomHex(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE email = ? AND device_id = ?").bind(email, deviceId),
    env.DB.prepare("INSERT INTO sessions (token_hash, email, device_id, created_at, last_seen) VALUES (?, ?, ?, ?, ?)")
      .bind(await sha256(token), email, deviceId, now, now),
    env.DB.prepare("UPDATE devices SET last_seen = ? WHERE email = ? AND device_id = ?").bind(now, email, deviceId),
  ]);
  await clearAttempts(env, "login:" + email);
  return json({ ok: true, email, expires_at: m.expires_at }, 200, { "set-cookie": sessionCookie(token, 60 * 60 * 24 * 30) });
}
