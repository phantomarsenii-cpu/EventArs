-- EventArs: облачная копия данных, вход через Google, напоминания.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  sub TEXT NOT NULL UNIQUE,          -- Google account id
  email TEXT,
  name TEXT,
  created INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0     -- счётчик изменений для синхронизации
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,             -- sha-256 токена, сам токен не храним
  user_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  used INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE logins (
  code TEXT PRIMARY KEY,             -- одноразовый код после входа (живёт 5 минут)
  user_id TEXT NOT NULL,
  nonce TEXT,
  created INTEGER NOT NULL
);
CREATE TABLE records (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,                -- venue | booking
  id TEXT NOT NULL,
  data TEXT,                         -- JSON; NULL, если удалено
  updated INTEGER NOT NULL,          -- время изменения на устройстве (кто позже — тот и прав)
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX records_seq ON records(user_id, seq);
CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_id TEXT,                      -- если вошли через Google: напоминания общие для всех устройств
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL
);
CREATE INDEX devices_user ON devices(user_id);
CREATE TABLE reminders (
  owner TEXT NOT NULL,               -- user_id или id устройства
  tag TEXT NOT NULL,
  at INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner, tag)
);
CREATE INDEX reminders_due ON reminders(sent, at);
