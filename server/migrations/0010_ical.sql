-- Синхронизация календарей через iCal. Только новые таблицы: старые не меняются.
-- ical_out — секретная ссылка на календарь зала (для Booking, Airbnb, Google Календаря). В событиях только «занято».
CREATE TABLE ical_out (
  token TEXT PRIMARY KEY,            -- секрет в ссылке; новая ссылка = новый токен, старая перестаёт работать
  company_id TEXT NOT NULL,
  venue_id TEXT NOT NULL,
  label TEXT NOT NULL,               -- текст события вместо данных клиента («Zajęte»)
  created INTEGER NOT NULL
);
CREATE UNIQUE INDEX ical_out_venue ON ical_out(company_id, venue_id);
-- ical_in — календари других площадок, которые сервер сам забирает и показывает в календаре зала.
CREATE TABLE ical_in (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  venue_id TEXT NOT NULL,
  name TEXT NOT NULL,                -- «Booking.com», «Airbnb»…
  url TEXT NOT NULL,
  created INTEGER NOT NULL,
  fetched INTEGER NOT NULL DEFAULT 0, -- когда последний раз забирали (удачно или нет)
  ok_at INTEGER NOT NULL DEFAULT 0,   -- когда последний раз удачно
  error TEXT,
  events TEXT NOT NULL DEFAULT '[]'   -- [{u, s, e, t}] — только время и заголовок события
);
CREATE INDEX ical_in_company ON ical_in(company_id);
CREATE INDEX ical_in_fetched ON ical_in(fetched);
