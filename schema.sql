-- Kalem Cevap: Cloudflare D1 tablolari. D1 konsolunda bir kez calistir.
CREATE TABLE IF NOT EXISTS members (
  email TEXT PRIMARY KEY,
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  expires_at INTEGER NOT NULL,          -- ms, bu tarihten sonra giris kapanir
  device_limit INTEGER NOT NULL DEFAULT 2,
  daily_limit INTEGER NOT NULL DEFAULT 60,
  note TEXT DEFAULT '',
  disabled INTEGER NOT NULL DEFAULT 0,
  terms_accepted_at INTEGER,             -- sozlesmeyi kabul ettigi an (ms)
  status TEXT NOT NULL DEFAULT 'active', -- pending: odeme bekliyor, active: acik
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  email TEXT NOT NULL,
  device_id TEXT NOT NULL,
  label TEXT DEFAULT '',
  first_seen INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  PRIMARY KEY (email, device_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  device_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_email ON sessions(email);
CREATE TABLE IF NOT EXISTS usage (
  email TEXT NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, day)
);
CREATE TABLE IF NOT EXISTS attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS hand (
  email TEXT PRIMARY KEY,
  data TEXT NOT NULL,          -- el yazisi cizimleri (JSON)
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  at INTEGER NOT NULL,             -- islem zamani (ms)
  mode TEXT NOT NULL,              -- ans: cevapla, check: kontrol, quiz: kart
  name TEXT DEFAULT '',            -- dosya adi
  pages INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS jobs_email_at ON jobs(email, at);
CREATE INDEX IF NOT EXISTS jobs_at ON jobs(at);
