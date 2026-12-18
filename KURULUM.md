# Hokka (eski adı Kalem Cevap): Cloudflare kurulumu

Bu sürüm Cloudflare Pages'te çalışır. Müşteri kaydı, ödeme onayı, cihaz kilidi, günlük kullanım hakkı ve satıcı paneli içerir.

## 1. Veritabanı (D1)
1. dash.cloudflare.com → **Storage & Databases → D1 → Create database**. Adı: `kalemcevap`.
2. Veritabanını aç → **Console** sekmesi. `schema.sql` dosyasının içini yapıştır ve **Execute**'a bas.

## 2. Site (Pages)
1. **Workers & Pages → Create → Pages → Connect to Git** → `KalemCevap` reposunu seç.
2. Branch: `cloudflare`. Framework: **None**. Build command ve build output directory boş kalsın.
3. **Save and Deploy**.

## 3. Ayarlar
Pages projesi → **Settings**:
- **Bindings → Add → D1 database**: Variable name `DB`, veritabanı `kalemcevap`.
- **Variables and Secrets** (tür: Secret):
  - `GEMINI_API_KEY`: Google AI Studio anahtarın.
  - `ADMIN_PASSWORD`: yönetici şifren. En az 8 karakter, kimseye verme.
  - `ADMIN_EMAIL` (isteğe bağlı): yazmazsan `aliefeertem11@gmail.com` kullanılır.
- Ayarlardan sonra **Deployments → Retry deployment** yap.

## 4. Kullanım
- Site: `https://<proje-adın>.pages.dev`. Panel: aynı adresin sonuna `/panel`.
- Panele `aliefeertem11@gmail.com` ve `ADMIN_PASSWORD` ile gir. Yönetici hesabı ilk girişte kendiliğinden açılır.
- Müşteri sitede **Kayıt ol** sekmesinden e-posta ve şifre belirler. Panelde **Ödeme bekleyenler** listesine düşer.
- Parayı aldıysan **Ödendi**, almadıysan **Ödenmedi**. Ödendi'de süre, listenin üstündeki seçimden gelir.
- Müşteri telefon değiştirirse panelde **Cihazı sıfırla**.

## Korumalar
- Her hesap en fazla 2 cihazda açılır. Panelden kişi başına 1-5 arası değiştirilebilir.
- Ödemesi onaylanmayan hesap giriş yapamaz.
- Günlük hak dolunca istek reddedilir. Gemini hata verirse hak geri verilir.
- Hatalı giriş ve kayıt denemeleri 15 dakikalığına sınırlanır.
