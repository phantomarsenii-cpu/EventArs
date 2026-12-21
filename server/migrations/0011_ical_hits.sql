-- Кто и когда забирал календарь зала по ссылке (Google, Apple, Booking…): видно владельцу, чтобы понять, работает ли связь.
ALTER TABLE ical_out ADD COLUMN hits TEXT NOT NULL DEFAULT '{}';  -- {"Google": время, "Booking.com": время, …}
