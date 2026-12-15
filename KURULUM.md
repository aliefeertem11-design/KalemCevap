# Kalem Cevap: Cloudflare kurulumu

Bu sürüm Netlify yerine Cloudflare Pages'te çalışır. Giriş sistemi, cihaz kilidi, günlük kullanım hakkı ve satıcı paneli içerir.

## 1. Veritabanı (D1)
1. dash.cloudflare.com → **Storage & Databases → D1 → Create database**. Adı: `kalemcevap`.
2. Veritabanını aç → **Console** sekmesi. `schema.sql` dosyasının içini yapıştır ve **Execute**'a bas.

## 2. Site (Pages)
1. **Workers & Pages → Create → Pages → Connect to Git** → `KalemCevap` reposunu seç.
2. Branch: `cloudflare`. Framework: **None**. Build command: boş. Build output directory: boş bırak.
3. **Save and Deploy**.

## 3. Ayarlar
Pages projesi → **Settings**:
- **Bindings → Add → D1 database**: Variable name `DB`, veritabanı `kalemcevap`.
- **Variables and Secrets** (tür: Secret):
  - `GEMINI_API_KEY`: Google AI Studio anahtarın.
  - `ADMIN_PASSWORD`: panel şifren. En az 8 karakter, kimseye verme.
- Ayarlardan sonra **Deployments → Retry deployment** yap.

## 4. Kullanım
- Müşteri sitesi: `https://<proje-adın>.pages.dev`
- Senin panelin: `https://<proje-adın>.pages.dev/panel`
- Panelden müşteri ekle → "Mesajı kopyala" → müşteriye gönder.
- Müşteri telefon değiştirirse panelde **Cihazı sıfırla**.

## Korumalar
- Her hesap varsayılan olarak tek cihaza kilitli. Başka cihazdan giriş reddedilir.
- Aynı anda tek oturum açık kalır.
- Günlük hak dolunca istek reddedilir. Gemini hata verirse hak geri verilir.
- Hatalı giriş ve panel denemeleri 15 dakikalığına sınırlanır.
