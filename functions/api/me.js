import { adminEmail, json, currentUser, usedToday, getCookie, sha256, sessionCookie } from "../_lib.js";

// GET: giris yapan kisi. DELETE: cikis.
export async function onRequestGet({ request, env }) {
  const u = await currentUser(env, request);
  if (!u) return json({ user: null }, 401);
  if (u.blocked) return json({ user: null, error: u.blocked }, 403);
  return json({ user: { email: u.email, expires_at: u.expires_at, daily_limit: u.daily_limit, used_today: await usedToday(env, u.email), admin: u.email === adminEmail(env) } });
}

export async function onRequestDelete({ request, env }) {
  const token = getCookie(request, "kc_session");
  if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
}
