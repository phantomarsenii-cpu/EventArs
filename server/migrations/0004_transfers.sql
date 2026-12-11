-- Перенос данных по коду (из браузера в установленное приложение или на другое устройство) без аккаунта.
-- Одноразовый: удаляется при получении или через 24 часа. Сам код не хранится — только его хэш.
CREATE TABLE transfers (
  hash TEXT NOT NULL,
  part INTEGER NOT NULL,        -- данные режутся на куски (ограничение размера строки в D1)
  parts INTEGER NOT NULL,
  chunk TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  PRIMARY KEY (hash, part)
);
CREATE INDEX transfers_expires ON transfers(expires);
