import type { ReactNode } from 'react';
import { useI18n } from '../i18n';
import { Icon, type IconName } from './Icon';
import { FACEBOOK, INSTAGRAM, STUDIO_MAIL, STUDIO_PROJECTS, STUDIO_SITE, mailHref, privacyHref } from '../lib/contacts';

function Row({ id, href, icon, bg, title, sub }: { id: string; href: string; icon: IconName; bg?: string; title: ReactNode; sub: string }) {
  const web = !href.startsWith('mailto:');
  return (
    <a className="li" id={id} href={href} {...(web ? { target: '_blank', rel: 'noopener noreferrer' } : {})} style={{ color: 'inherit', textDecoration: 'none' }}>
      <span className="av" style={bg ? { background: bg } : undefined}><Icon n={icon} /></span>
      <span style={{ minWidth: 0 }}><b>{title}</b><small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</small></span>
      <Icon n={web ? 'ext' : 'r'} />
    </a>
  );
}

/** Связь с разработчиком и ссылки на студию. Обычные ссылки: работают без входа в аккаунт и сами ничего не отправляют. */
export function ContactLinks() {
  const { t, lang } = useI18n();
  return (
    <div id="contacts-list">
      <Row id="ct-mail" href={mailHref('EventArs')} icon="mail" title={t('ct_mail')} sub={STUDIO_MAIL} />
      <Row id="ct-ig" href={INSTAGRAM} icon="insta" bg="linear-gradient(45deg,#F9CE34,#EE2A7B,#6228D7)" title="Instagram" sub="@apstudiomobile" />
      {FACEBOOK && <Row id="ct-fb" href={FACEBOOK} icon="fb" bg="#1877F2" title="Facebook" sub="AP Studio Mobile" />}
      <Row id="ct-all" href={STUDIO_PROJECTS} icon="grid" title={t('ct_all')} sub={t('ct_allS')} />
      <Row id="ct-site" href={STUDIO_SITE} icon="globe" title={t('ct_site')} sub="apstudiomobile.pl" />
      <Row id="ct-privacy" href={privacyHref(lang)} icon="shield" title={t('acc_privacy')} sub={t('ct_privacyS')} />
    </div>
  );
}

export function ContactsSheet() {
  const { t } = useI18n();
  return (
    <>
      <h2>{t('ct_title')}</h2>
      <p className="empty">{t('ct_info')}</p>
      <ContactLinks />
    </>
  );
}
