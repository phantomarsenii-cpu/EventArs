-- Разрешения участников (галочки). NULL — не заданы: права по роли, как было (см. PRESET в src/roles.ts).
ALTER TABLE members ADD COLUMN perms TEXT;
ALTER TABLE invites ADD COLUMN perms TEXT;
