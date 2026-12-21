-- Сообщения разработчика всем пользователям (например, «со следующего месяца — подписки»).
-- Новые таблицы, старые не меняются.
CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  texts TEXT NOT NULL,              -- JSON: {"*": {"t": заголовок, "b": текст}, "pl": {...}, ...}; "*" — для всех остальных языков
  push INTEGER NOT NULL DEFAULT 0,  -- отправлялось ли push-уведомлением
  recipients INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, -- 0 — скрыто, в приложении больше не показывается
  admin_id TEXT
);
CREATE TABLE announcement_reads (
  ann_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (ann_id, user_id)
);
