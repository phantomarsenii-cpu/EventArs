-- Подписки. Только новые колонки и таблицы: существующие данные не меняются.
-- Пока в настройках сервера BILLING не "on", всё это не используется и у всех полный доступ.
ALTER TABLE companies ADD COLUMN trial_until INTEGER;   -- конец пробного периода (мс)
ALTER TABLE companies ADD COLUMN paid_until INTEGER;    -- оплачено до (мс)
ALTER TABLE companies ADD COLUMN plan TEXT;             -- month | year
ALTER TABLE companies ADD COLUMN sub_provider TEXT;     -- polar | manual
ALTER TABLE companies ADD COLUMN sub_id TEXT;           -- id подписки у поставщика
ALTER TABLE companies ADD COLUMN sub_status TEXT;       -- active | canceling | canceled | past_due

-- Журнал платежей (для учёта продаж). Суммы — в минимальных единицах валюты (гроши, центы).
CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  provider TEXT NOT NULL,     -- polar | manual
  ext_id TEXT,                -- id заказа у поставщика
  amount INTEGER NOT NULL,    -- заплатил клиент (с налогом)
  tax INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL,
  plan TEXT,
  created INTEGER NOT NULL,
  note TEXT
);
CREATE UNIQUE INDEX payments_ext ON payments(provider, ext_id);
CREATE INDEX payments_created ON payments(created);
CREATE INDEX payments_company ON payments(company_id);

-- Настройки и кэш (цены поставщика, лимит за квартал).
CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL);

-- Уже обработанные уведомления поставщика (повтор не применяем дважды).
CREATE TABLE webhook_events (id TEXT PRIMARY KEY, received INTEGER NOT NULL);
