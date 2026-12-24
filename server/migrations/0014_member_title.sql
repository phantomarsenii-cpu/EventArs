-- Своё название должности участника («Уборщица», «Охрана») и роль «Только календарь» (role='calendar', без новых колонок).
ALTER TABLE members ADD COLUMN title TEXT;
ALTER TABLE invites ADD COLUMN title TEXT;
