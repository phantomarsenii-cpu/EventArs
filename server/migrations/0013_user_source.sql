-- Откуда пришёл пользователь: метка utm_source из ссылки в соцсетях (tiktok, instagram, facebook, youtube…)
-- и utm_campaign. Пишется только новому аккаунту при первом входе. Только новые столбцы, старые не меняются.
ALTER TABLE users ADD COLUMN src TEXT;
ALTER TABLE users ADD COLUMN src_campaign TEXT;
