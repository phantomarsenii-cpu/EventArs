-- История ручных действий разработчика с доступом компаний (выдача, пробный период, отзыв):
-- состояние до и после — чтобы любое действие можно было отменить.
CREATE TABLE admin_actions (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  action TEXT NOT NULL,       -- extend | trial | revoke
  months INTEGER,
  days INTEGER,
  before TEXT NOT NULL,       -- JSON: paid_until, trial_until, plan, sub_provider, sub_status
  after TEXT NOT NULL,
  payment_id TEXT,            -- запись в журнале платежей (оплата или возврат)
  amount INTEGER,
  currency TEXT,
  note TEXT,
  admin_id TEXT,
  created INTEGER NOT NULL,
  undone INTEGER              -- когда отменено
);
CREATE INDEX admin_actions_company ON admin_actions(company_id, created);
