// Ortak yardimcilar: sifre, oturum, limitler.
export const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
export const randomHex = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

export async function hashPassword(password, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g).map(h => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return { hash: hex(bits), salt: hex(salt) };
}

export function safeEqual(a, b) {
  a = String(a || ""); b = String(b || "");
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export const normEmail = (e) => String(e || "").trim().toLowerCase();
export const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // Istanbul gunu

// Deneme siniri. limited: sadece okur. bump: bir basarisiz deneme ekler.
const WIN = 15 * 60e3;
export async function limited(env, key, max) {
  const row = await env.DB.prepare("SELECT count, window_start FROM attempts WHERE key = ?").bind(key).first();
  return !!(row && Date.now() - row.window_start <= WIN && row.count >= max);
}
export async function bump(env, key) {
  const now = Date.now();
  const row = await env.DB.prepare("SELECT window_start FROM attempts WHERE key = ?").bind(key).first();
  if (!row || now - row.window_start > WIN) await env.DB.prepare("INSERT OR REPLACE INTO attempts (key, count, window_start) VALUES (?, 1, ?)").bind(key, now).run();
  else await env.DB.prepare("UPDATE attempts SET count = count + 1 WHERE key = ?").bind(key).run();
}
// Her cagrida sayar (kayit gibi islemler icin).
export async function tooMany(env, key, max = 8) {
  const now = Date.now(), win = 15 * 60e3;
  const row = await env.DB.prepare("SELECT count, window_start FROM attempts WHERE key = ?").bind(key).first();
  if (!row || now - row.window_start > win) {
    await env.DB.prepare("INSERT OR REPLACE INTO attempts (key, count, window_start) VALUES (?, 1, ?)").bind(key, now).run();
    return false;
  }
  await env.DB.prepare("UPDATE attempts SET count = count + 1 WHERE key = ?").bind(key).run();
  return row.count + 1 > max;
}
export const clearAttempts = (env, key) => env.DB.prepare("DELETE FROM attempts WHERE key = ?").bind(key).run();

export function getCookie(request, name) {
  const m = (request.headers.get("cookie") || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? decodeURIComponent(m[1]) : "";
}
export const sessionCookie = (token, maxAge) =>
  `kc_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

// Oturumu kontrol eder. Uye silinmis, kapatilmis ya da suresi dolmussa null doner.
export async function currentUser(env, request) {
  const token = getCookie(request, "kc_session");
  if (!token) return null;
  const th = await sha256(token);
  const row = await env.DB.prepare(
    `SELECT s.email, s.device_id, s.last_seen, m.expires_at, m.daily_limit, m.disabled, m.status
     FROM sessions s JOIN members m ON m.email = s.email WHERE s.token_hash = ?`).bind(th).first();
  if (!row) return null;
  if (row.disabled || row.status === "pending") return { ...row, blocked: row.disabled ? "disabled" : "pending" };
  if (row.expires_at < Date.now()) return { ...row, blocked: "expired" };
  const dev = await env.DB.prepare("SELECT 1 FROM devices WHERE email = ? AND device_id = ?").bind(row.email, row.device_id).first();
  if (!dev) { await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(th).run(); return null; }
  if (Date.now() - row.last_seen > 10 * 60e3) {
    await env.DB.batch([
      env.DB.prepare("UPDATE sessions SET last_seen = ? WHERE token_hash = ?").bind(Date.now(), th),
      env.DB.prepare("UPDATE devices SET last_seen = ? WHERE email = ? AND device_id = ?").bind(Date.now(), row.email, row.device_id),
    ]);
  }
  return row;
}

export async function usedToday(env, email) {
  const r = await env.DB.prepare("SELECT count FROM usage WHERE email = ? AND day = ?").bind(email, today()).first();
  return r ? r.count : 0;
}

export const adminEmail = (env) => normEmail(env.ADMIN_EMAIL || "aliefeertem11@gmail.com");

// Yonetici: ADMIN_EMAIL ile giris yapmis, suresi dolmamis oturum.
export async function isAdmin(env, request) {
  const u = await currentUser(env, request);
  return !!(u && !u.blocked && u.email === adminEmail(env));
}
