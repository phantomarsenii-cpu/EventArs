-- Удалённое хранится в облаке 14 дней: запись помечается удалённой, но её последняя версия остаётся (data),
-- пока не пройдёт срок. Так данные можно восстановить, если их удалил посторонний (например, с чужого телефона).
ALTER TABLE records ADD COLUMN deleted_at INTEGER;
CREATE INDEX records_trash ON records(company_id, deleted, deleted_at);
-- Удаление аккаунта — через 14 дней. Вход за это время отменяет удаление.
ALTER TABLE users ADD COLUMN delete_at INTEGER;
