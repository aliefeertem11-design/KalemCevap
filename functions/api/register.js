import { json, hashPassword, normEmail, tooMany, adminEmail } from "../_lib.js";

// POST {email, password}: musteri kendi kaydini olusturur. Odeme onaylanana kadar "pending" kalir.
export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = normEmail(b.email), password = String(b.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return json({ message: "E-posta geçersiz." }, 400);
  if (password.length < 6 || password.length > 100) return json({ message: "Şifre en az 6 karakter olmalı." }, 400);
  if (b.accepted !== true) return json({ message: "Kayıt için Kullanım Sözleşmesini kabul etmelisin." }, 400);
  if (email === adminEmail(env)) return json({ message: "Bu e-posta kullanılamaz." }, 400);

  const ip = request.headers.get("cf-connecting-ip") || "x";
  if (await tooMany(env, "reg:" + ip, 30)) return json({ message: "Çok fazla kayıt denemesi. 15 dakika sonra tekrar dene." }, 429);

  const exists = await env.DB.prepare("SELECT status FROM members WHERE email = ?").bind(email).first();
  if (exists) return json({ message: exists.status === "pending" ? "Bu e-posta zaten onay bekliyor." : "Bu e-postayla hesap var. Giriş yap." }, 409);

  const { hash, salt } = await hashPassword(password);
  await env.DB.prepare(
    "INSERT INTO members (email, pass_hash, pass_salt, expires_at, device_limit, daily_limit, note, status, terms_accepted_at, created_at) VALUES (?, ?, ?, 0, 2, 60, '', 'pending', ?, ?)")
    .bind(email, hash, salt, Date.now(), Date.now()).run();
  return json({ ok: true, message: "Kaydın alındı. Ödemeni yapınca hesabın açılacak." });
}
