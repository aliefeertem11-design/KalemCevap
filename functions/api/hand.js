// Kullanicinin el yazisi cizimleri. GET: getir. PUT/POST: kaydet (POST, sayfa kapanirken sendBeacon icin).
import { json, currentUser } from "../_lib.js";

export async function onRequestGet({ request, env }) {
  const u = await currentUser(env, request);
  if (!u || u.blocked) return json({ error: "Giriş gerekli." }, 401);
  const r = await env.DB.prepare("SELECT data FROM hand WHERE email = ?").bind(u.email).first();
  let data = null; try { data = r ? JSON.parse(r.data) : null; } catch {}
  return json({ data });
}

async function put({ request, env }) {
  const u = await currentUser(env, request);
  if (!u || u.blocked) return json({ error: "Giriş gerekli." }, 401);
  const text = await request.text();
  if (text.length > 800000) return json({ error: "Çok büyük." }, 413);
  let b; try { b = JSON.parse(text); } catch { return json({ error: "Geçersiz." }, 400); }
  const d = b && b.data;
  if (!d || typeof d !== "object" || typeof d.g !== "object") return json({ error: "Geçersiz." }, 400);
  // sadece beklenen bicim: { g: { karakter: [ [ [sayi,...], ... ], ... ] } }
  const clean = { v: 1, g: {} };
  for (const [ch, list] of Object.entries(d.g)) {
    if ([...ch].length !== 1 || !Array.isArray(list)) continue;
    clean.g[ch] = list.slice(0, 5).map(strokes => (Array.isArray(strokes) ? strokes : []).slice(0, 30)
      .map(s => (Array.isArray(s) ? s : []).slice(0, 600).map(n => Math.max(-500, Math.min(1500, Math.round(+n) || 0)))));
  }
  await env.DB.prepare("INSERT INTO hand (email, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
    .bind(u.email, JSON.stringify(clean), Date.now()).run();
  return json({ ok: true });
}
export const onRequestPut = put;
export const onRequestPost = put;
