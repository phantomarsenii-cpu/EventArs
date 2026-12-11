-- Компании и роли. Данные каждого пользователя становятся его компанией (id компании = id пользователя),
-- пользователь — её владелец. Ни одна запись не удаляется и не меняется, только переименовывается колонка.
CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0
);
INSERT INTO companies (id, name, owner_id, created, seq)
  SELECT id, COALESCE(NULLIF(name, ''), email, 'EventArs'), id, created, seq FROM users;

CREATE TABLE members (
  company_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,                -- owner | admin | manager | viewer
  created INTEGER NOT NULL,
  PRIMARY KEY (company_id, user_id)
);
CREATE INDEX members_user ON members(user_id);
INSERT INTO members (company_id, user_id, role, created) SELECT id, id, 'owner', created FROM users;

ALTER TABLE records RENAME COLUMN user_id TO company_id;

CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,   -- сам токен (из ссылки / QR) не храним
  company_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used_by TEXT,
  used_at INTEGER
);
CREATE INDEX invites_company ON invites(company_id);
