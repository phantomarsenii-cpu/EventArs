import { useCallback, useEffect, useId, useState } from 'react';
import { useBackStep } from '../lib/useBackStep';
import { renderSVG } from 'uqr';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { GoogleButton } from '../components/GoogleButton';
import { ApiError } from '../lib/api';
import { canManage, grantablePerms, PERMS, STAFF, type Perm, type Role } from '../lib/roles';
import { dropCompany, switchCompany } from '../lib/sync';
import {
  acceptInvite, createCompany, createInvite, listInvites, listMembers, previewInvite, removeMember, renameCompany, revokeInvite, setAccess,
  type Invite, type Member, type NewInvite,
} from '../lib/teams';

const initial = (s: string) => (s.trim().charAt(0) || '?').toUpperCase();
type Staff = Exclude<Role, 'owner'>;
const ROLE_ICON = { admin: 'shield', manager: 'user', viewer: 'eye', calendar: 'cal' } as const;
type T = ReturnType<typeof useI18n>['t'];
const roleName = (t: T, r: Role) => t(('role_' + r) as 'role_owner');
/** Как называть участника: своя должность («Уборщица»), иначе роль. */
const who = (t: T, r: Role, title?: string | null) => (r !== 'owner' && title) || roleName(t, r);
const permName = (t: T, p: Perm) => t(('perm_' + p) as 'perm_create');
/** Кратко: что может участник. */
const permSummary = (t: T, role: Role, perms: Perm[]) =>
  role === 'owner' ? t('tm_ownerAll') : role === 'calendar' ? t('tm_calShort') : perms.length ? perms.map((p) => permName(t, p)).join(' · ') : t('perm_none');

/**
 * Должность (своими словами), роль и галочки разрешений. Выбор роли подставляет подсказку — галочки меняются вручную.
 * «Только календарь» — без галочек: даты и помещения, без данных клиентов (их не отдаёт сервер).
 */
function AccessEditor({ role, perms, allowed, title, onTitle, onChange }: { role: Staff; perms: Perm[]; allowed: Perm[]; title: string; onTitle: (s: string) => void; onChange: (role: Staff, perms: Perm[]) => void }) {
  const { t } = useI18n();
  const nm = useId();
  return (
    <div className="acc-ed">
      <label className="fld"><span>{t('tm_title')}</span>
        <input id="tm-title" value={title} maxLength={40} autoComplete="off" placeholder={t('tm_titlePh')} onChange={(e) => onTitle(e.target.value)} /></label>
      <h4 className="acc-h">{t('tm_roleLabel')}</h4>
      <div className="roles tm-role" role="radiogroup" aria-label={t('tm_roleLabel')}>
        {STAFF.map((r) => (
          <label key={r} className="role-opt">
            <input type="radio" name={nm} data-role={r} checked={role === r} onChange={() => onChange(r, r === 'calendar' ? [] : perms)} />
            <i className="role-ic"><Icon n={ROLE_ICON[r]} /></i>
            <span className="role-t"><b>{roleName(t, r)}</b>{r === 'calendar' && <small>{t('tm_calShort')}</small>}</span>
            <i className="role-dot" aria-hidden="true"><Icon n="check" /></i>
          </label>
        ))}
      </div>
      {role === 'calendar' ? (
        <div className="cal-only" id="tm-calinfo">
          <Icon n="eye" />
          <span><b>{t('tm_calSees')}</b><small>{t('tm_calHides')}</small></span>
        </div>
      ) : <>
      <p className="acc-note">{t('tm_roleHint')}</p>
      <h4 className="acc-h">{t('tm_perms')}</h4>
      <p className="acc-note">{t('tm_permsHint')}</p>
      <div className="perm-list">
        {PERMS.filter((p) => allowed.includes(p)).map((p) => (
          <label className="perm-opt" key={p}>
            <span><b>{permName(t, p)}</b><small>{t(('perm_' + p + 'S') as 'perm_createS')}</small></span>
            <input type="checkbox" data-perm={p} checked={perms.includes(p)}
              onChange={(e) => onChange(role, PERMS.filter((x) => (x === p ? e.target.checked : perms.includes(x))))} />
            <i className="perm-box" aria-hidden="true"><Icon n="check" /></i>
          </label>
        ))}
      </div>
      </>}
    </div>
  );
}

/** Раздел «Команда»: компания, участники с ролями, приглашения по ссылке и QR-коду. */
export function Team() {
  const app = useApp();
  const { t } = useI18n();
  return (
    <>
      <div className="hd pg"><h2>{t('nav_team')}</h2></div>
      {app.invite && !(app.sheet.open && app.sheet.key === 'join') && <InviteCard token={app.invite} />}
      {app.invite ? null : app.auth ? <SignedIn /> : (
        <>
          <p className="empty" id="tm-login">{t('tm_needLogin')}</p>
          <button className="btn pri" onClick={() => app.go('account')}><Icon n="account" />{t('acc_signin')}</button>
        </>
      )}
      <RolesInfo />
    </>
  );
}

/** Окно приглашения: открывается сразу, как только человек пришёл по ссылке или QR-коду. Сначала вход через Google. */
export function JoinSheet({ token }: { token: string }) {
  const { t } = useI18n();
  return (
    <>
      <h2>{t('tm_inv')}</h2>
      <InviteCard token={token} inSheet />
    </>
  );
}

/** Приглашение, открытое по ссылке: показать, кто и куда зовёт, и принять (после входа). */
function InviteCard({ token, inSheet }: { token: string; inSheet?: boolean }) {
  const app = useApp();
  const { t } = useI18n();
  const [info, setInfo] = useState<{ company: string; role: Role; perms: Perm[]; title?: string | null; by: string } | null>(null);
  const [bad, setBad] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    previewInvite(token).then(setInfo).catch((e) => {
      if (e instanceof ApiError && e.status < 500) setBad(true);
    });
  }, [token]);
  const accept = async () => {
    setBusy(true);
    try {
      const r = await acceptInvite(token);
      app.dropInvite();
      if (inSheet) app.closeSheet();
      app.toast(t('tm_joined', { c: r.name }));
      await app.refreshCompanies();
      setTimeout(() => app.openCompany(r.company), 900);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.status < 500 && e.status !== 401) { app.dropInvite(); app.toast(t('tm_invBad')); }
      else app.toast(t('tm_err'));
    }
  };
  const decline = () => { app.dropInvite(); if (inSheet) app.closeSheet(); };
  return (
    <div className="kpi" id={inSheet ? 'tm-join' : 'tm-invite'} style={{ marginBottom: 14 }}>
      {!inSheet && <b style={{ fontSize: 20, whiteSpace: 'normal' }}><Icon n="team" /> {t('tm_inv')}</b>}
      {bad ? <small style={{ marginTop: 8, color: 'var(--warn)' }}>{t('tm_invBad')}</small>
        : !info ? <small style={{ marginTop: 8 }}>{t('tm_invChecking')}</small>
        : <>
          <small style={{ marginTop: 8, fontSize: 16, color: 'var(--ink)' }}>{t('tm_invText', { by: info.by || '—', c: info.company, r: who(t, info.role, info.title) })}</small>
          <small style={{ marginTop: 6 }}>{t('tm_perms')}: {permSummary(t, info.role, info.perms)}</small>
        </>}
      {!bad && info && (app.auth ? (
        <div className="acts" style={{ marginTop: 12 }}>
          <button className="btn pri" id="tm-accept" disabled={busy} onClick={accept}><Icon n="check" />{t('tm_accept')}</button>
          <button className="btn ghost" disabled={busy} onClick={decline}>{t('tm_decline')}</button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }} id="tm-join-login">
          <small style={{ marginBottom: 10, fontSize: 15, color: 'var(--ink)', whiteSpace: 'normal' }}>{t('tm_invLogin')}</small>
          {app.loginBusy ? <small>{t('acc_logging')}</small> : <GoogleButton />}
        </div>
      ))}
      {bad && <button className="btn ghost" style={{ marginTop: 10 }} onClick={decline}>{t('tm_decline')}</button>}
    </div>
  );
}

function SignedIn() {
  const app = useApp();
  const { t } = useI18n();
  const cid = app.activeCompany || app.personal?.id || null;
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [err, setErr] = useState(false);
  const load = useCallback(async () => {
    if (!cid) return;
    try {
      const [m, i] = await Promise.all([listMembers(cid), app.can.team ? listInvites(cid) : Promise.resolve([])]);
      setMembers(m); setInvites(i); setErr(false);
    } catch { setErr(true); }
  }, [cid, app.can.team]);
  useEffect(() => { load(); }, [load]);

  if (!cid) return <p className="empty">{app.companies.length ? t('tm_err') : t('tm_invChecking')}</p>;
  return (
    <>
      <CompanyCard cid={cid} count={members?.length} />
      {app.can.team && (
        <button className="btn pri" id="tm-invite-open" style={{ width: '100%', marginBottom: 4 }} onClick={() => app.openSheet(<InviteFormSheet cid={cid} onDone={load} />, 'invform')}>
          <Icon n="plus" />{t('tm_newInvite')}
        </button>
      )}
      <h3 className="sec set-g">{t('tm_members')}{members ? ' · ' + members.length : ''}</h3>
      {err && <p className="empty" style={{ color: 'var(--warn)' }}>{t('tm_err')}</p>}
      <div id="tm-members">{members?.map((m) => <MemberRow key={m.id} cid={cid} m={m} onDone={load} />)}</div>
      <h3 className="sec set-g">{t('nav_more')}</h3>
      {app.can.team && invites.length > 0 && (
        <button className="li" id="tm-invites" onClick={() => app.openSheet(<InvitesSheet cid={cid} list={invites} onDone={load} />, 'invites')}>
          <span className="av"><Icon n="qr" /></span><span><b>{t('tm_invites')}</b><small>{t('tm_invRowS', { n: invites.length })}</small></span><Icon n="r" />
        </button>
      )}
      <button className="li" id="tm-companies-row" onClick={() => app.openSheet(<CompaniesSheet />, 'companies')}>
        <span className="av"><Icon n="venues" /></span><span><b>{t('tm_companies')}</b><small>{t('tm_coRowS', { c: app.company?.name || '—', n: app.companies.length })}</small></span><Icon n="r" />
      </button>
    </>
  );
}

/** Название компании и своя роль; администратор и владелец могут переименовать (в панели). */
function CompanyCard({ cid, count }: { cid: string; count?: number }) {
  const app = useApp();
  const { t } = useI18n();
  const c = app.company;
  // название по умолчанию — имя владельца из Google: подсказываем задать название фирмы
  const plain = !!c && (c.name === 'EventArs' || (!!app.auth?.name && c.name === app.auth.name));
  const body = (
    <>
      <span className="av">{initial(c?.name || '?')}</span>
      <span style={{ minWidth: 0 }}>
        <b id="tm-cname">{c?.name || '—'}</b>
        <small>{t('tm_yourRole', { r: who(t, app.role, app.company?.title) })}{count ? ' · ' + t('tm_members_n', { n: count }) : ''}</small>
        {app.can.team && plain && <small style={{ color: 'var(--warn)', whiteSpace: 'normal' }}>{t('tm_nameHint')}</small>}
      </span>
    </>
  );
  return app.can.team
    ? <button className="li" id="tm-company" onClick={() => app.openSheet(<RenameSheet cid={cid} plain={plain} />, 'rename')}>{body}<Icon n="edit" /></button>
    : <div className="li" id="tm-company">{body}<span /></div>;
}

function RenameSheet({ cid, plain }: { cid: string; plain: boolean }) {
  const app = useApp();
  const { t } = useI18n();
  const [name, setName] = useState(plain ? '' : app.company?.name || '');
  const save = async () => {
    const n = name.trim();
    if (!n) return;
    try { await renameCompany(cid, n); await app.refreshCompanies(); app.sheetBack(); app.toast(t('tm_renamed')); } catch { app.toast(t('tm_err')); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2>{t('tm_rename')}</h2>
      <label className="fld"><span>{t('tm_name')}</span><input id="tm-name" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} /></label>
      <button className="btn pri" type="submit" style={{ width: '100%' }}>{t('tm_save')}</button>
    </form>
  );
}

/** Новое приглашение: роль и разрешения выбираются до создания ссылки. */
function InviteFormSheet({ cid, onDone }: { cid: string; onDone: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const allowed = grantablePerms(app.role, app.perms);
  const [busy, setBusy] = useState(false);
  const [role, setRoleS] = useState<Staff>('manager');
  const [perms, setPerms] = useState<Perm[]>([]); // по умолчанию ничего: владелец отмечает сам
  const [title, setTitle] = useState('');
  const make = async () => {
    setBusy(true);
    try {
      const inv = await createInvite(cid, role, perms, title);
      app.openSheet(<InviteSheet inv={inv} />, 'invite', 'replace');
      onDone();
    } catch { app.toast(t('tm_err')); setBusy(false); }
  };
  return (
    <>
      <h2>{t('tm_newInvite')}</h2>
      <p className="empty">{t('tm_info')}</p>
      <div id="tm-invite-form">
        <small className="acc-note" style={{ display: 'block', marginBottom: 10 }}>{t('tm_invSees', { c: app.company?.name || '—' }).split(/(?<=[.!?])\s/)[0]}</small>
        <AccessEditor role={role} perms={perms} allowed={allowed} title={title} onTitle={setTitle} onChange={(r, p) => { setRoleS(r); setPerms(p); }} />
        <button className="btn pri" id="tm-make" style={{ width: '100%', marginTop: 12 }} disabled={busy} onClick={make}><Icon n="qr" />{t('tm_makeInvite')}</button>
      </div>
    </>
  );
}

/** Ссылки-приглашения, которые ещё действуют: можно отозвать. */
function InvitesSheet({ cid, list, onDone }: { cid: string; list: Invite[]; onDone: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const [items, setItems] = useState(list);
  return (
    <>
      <h2>{t('tm_invites')}</h2>
      {!items.length && <p className="empty">—</p>}
      {items.map((i) => (
        <div className="li" key={i.id} data-inv={i.id}>
          <span className="av"><Icon n="qr" /></span>
          <span><b>{who(t, i.role, i.title)}</b><small style={{ whiteSpace: 'normal' }}>{i.title ? roleName(t, i.role) + ' · ' : ''}{permSummary(t, i.role, i.perms)}</small><small>{t('tm_until', { d: new Date(i.expires).toLocaleDateString(app.i18n.loc, { day: 'numeric', month: 'short' }) })}</small></span>
          <button className="chipb" onClick={async () => {
            try { await revokeInvite(cid, i.id); app.toast(t('tm_revoked')); setItems((x) => x.filter((y) => y.id !== i.id)); onDone(); } catch { app.toast(t('tm_err')); }
          }}>{t('tm_revoke')}</button>
        </div>
      ))}
    </>
  );
}

/** Готовое приглашение: QR-код, ссылка, «Поделиться». */
function InviteSheet({ inv }: { inv: NewInvite }) {
  const app = useApp();
  const { t } = useI18n();
  const svg = renderSVG(inv.url, { border: 2 });
  const rname = who(t, inv.role, inv.title);
  const share = async () => {
    try { await navigator.share({ title: 'EventArs', text: t('tm_invText', { by: app.auth?.name || app.auth?.email || '', c: app.company?.name || '', r: rname }), url: inv.url }); }
    catch { /* закрыли окно «Поделиться» */ }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(inv.url); app.toast(t('tm_copied')); }
    catch { window.prompt(t('tm_copy'), inv.url); }
  };
  return (
    <>
      <h2>{t('tm_inviteAs', { r: rname })}</h2>
      <p className="empty">{t('tm_perms')}: {permSummary(t, inv.role, inv.perms)}</p>
      <p className="empty">{t('tm_inviteInfo')}</p>
      <div className="qr" id="tm-qr" style={{ background: '#fff', borderRadius: 18, padding: 12, maxWidth: 280, margin: '0 auto 12px' }} dangerouslySetInnerHTML={{ __html: svg }} />
      <input className="srch" id="tm-link" readOnly value={inv.url} onFocus={(e) => e.target.select()} style={{ marginBottom: 10 }} />
      <div className="acts" style={{ gridTemplateColumns: '1fr' }}>
        {'share' in navigator && <button className="btn pri" onClick={share}><Icon n="r" />{t('tm_share')}</button>}
        <button className={'share' in navigator ? 'btn ghost' : 'btn pri'} id="tm-copy" onClick={copy}><Icon n="copy" />{t('tm_copy')}</button>
      </div>
      <p className="empty" style={{ marginTop: 10 }}>{t('tm_until', { d: new Date(inv.expires).toLocaleString(app.i18n.loc, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}</p>
    </>
  );
}

/** Участник в списке: имя и роль одной строкой; права и удаление — в панели. */
function MemberRow({ cid, m, onDone }: { cid: string; m: Member; onDone: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const manage = !m.me && canManage(app.role, app.perms, m.role, m.perms);
  const leave = m.me && m.role !== 'owner';
  const name = m.name || m.email;
  const body = (
    <>
      <span className="av">{initial(name)}</span>
      <span style={{ minWidth: 0 }}>
        <b>{name}{m.me && <span className="mute" style={{ fontWeight: 600 }}> · {t('tm_you')}</span>}</b>
        <small className="perms">{m.role === 'owner' ? roleName(t, m.role) : (m.title ? m.title + ' · ' : '') + (m.title && m.role === 'calendar' ? '' : roleName(t, m.role) + ' · ') + permSummary(t, m.role, m.perms)}</small>
      </span>
    </>
  );
  return manage || leave
    ? <button className="li" data-member={m.id} onClick={() => app.openSheet(<MemberSheet cid={cid} m={m} onDone={onDone} />, 'member')}>{body}<Icon n="r" /></button>
    : <div className="li" data-member={m.id}>{body}<span /></div>;
}

/** Участник: роль и разрешения (если есть права), удаление в два нажатия; себе — «Выйти из компании». */
function MemberSheet({ cid, m, onDone }: { cid: string; m: Member; onDone: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const [arm, setArm] = useState(false);
  const [role, setRoleS] = useState<Staff>(m.role === 'owner' ? 'admin' : m.role);
  const [perms, setPerms] = useState<Perm[]>(m.perms);
  const [title, setTitle] = useState(m.title || '');
  const manage = !m.me && canManage(app.role, app.perms, m.role, m.perms);
  const name = m.name || m.email;
  const save = async () => {
    try { await setAccess(cid, m.id, role, perms, title); app.toast(t('tm_accessSaved')); app.sheetBack(); onDone(); } catch { app.toast(t('tm_err')); }
  };
  const act = async () => {
    if (!arm) return setArm(true);
    try {
      await removeMember(cid, m.id);
      app.closeSheet();
      if (m.me) {
        app.toast(t('tm_left'));
        await dropCompany(cid);
        setTimeout(() => switchCompany(null), 600);
      } else { app.toast(t('tm_removed')); onDone(); }
    } catch { app.toast(t('tm_err')); }
  };
  return (
    <>
      <h2 style={{ overflowWrap: 'anywhere' }}>{name}</h2>
      {m.name && <p className="acc-note" style={{ overflowWrap: 'anywhere' }}>{m.email}</p>}
      {manage ? (
        <>
          <AccessEditor role={role} perms={perms} allowed={grantablePerms(app.role, app.perms)} title={title} onTitle={setTitle} onChange={(r, p) => { setRoleS(r); setPerms(p); }} />
          <button className="btn pri tm-save" style={{ width: '100%', marginTop: 12 }} onClick={save}>{t('tm_save')}</button>
        </>
      ) : <p className="empty">{who(t, m.role, m.title)} · {permSummary(t, m.role, m.perms)}</p>}
      <button className={arm ? 'btn danger' : 'btn ghost'} style={{ marginTop: 10, minHeight: 44, width: '100%' }} onClick={act}>
        <Icon n={m.me ? 'logout' : 'trash'} />{arm ? t(m.me ? 'tm_leaveAsk' : 'tm_removeAsk') : t(m.me ? 'tm_leave' : 'tm_remove')}
      </button>
    </>
  );
}

/** Все компании, где состоит пользователь: переключение и создание новой. */
function CompaniesSheet() {
  const app = useApp();
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  useBackStep(adding, () => setAdding(false));
  const [name, setName] = useState('');
  const cur = app.company?.id;
  const create = async () => {
    const n = name.trim();
    if (!n) return;
    try {
      const r = await createCompany(n);
      await app.refreshCompanies();
      app.closeSheet();
      app.openCompany(r.id);
    } catch { app.toast(t('tm_err')); }
  };
  return (
    <>
      <h2>{t('tm_companies')}</h2>
      <div id="tm-companies">
        {app.companies.map((c) => (
          <button className="li" key={c.id} data-company={c.id} onClick={() => { if (c.id === cur) return; app.closeSheet(); app.openCompany(c.id); }}>
            <span className="av">{initial(c.name)}</span>
            <span><b>{c.name}</b><small>{who(t, c.role, c.title)}{c.personal ? ' · ' + t('tm_own') : ''} · {t('tm_members_n', { n: c.members })}</small></span>
            {c.id === cur ? <span className="soon">{t('tm_current')}</span> : <span className="soon" style={{ color: 'var(--vi)' }}>{t('tm_open')}</span>}
          </button>
        ))}
      </div>
      {adding ? (
        <form onSubmit={(e) => { e.preventDefault(); create(); }}>
          <p className="empty">{t('tm_newInfo')}</p>
          <label className="fld"><span>{t('tm_name')}</span><input id="tm-newname" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} /></label>
          <div className="acts" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className="btn pri" type="submit">{t('tm_create')}</button>
            <button className="btn ghost" type="button" onClick={() => setAdding(false)}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <button className="btn ghost" id="tm-new" onClick={() => setAdding(true)}><Icon n="plus" />{t('tm_new')}</button>
      )}
    </>
  );
}

function RolesInfo() {
  const app = useApp();
  const { t } = useI18n();
  return (
    <button className="li" id="tm-perms-tg" onClick={() => app.openSheet(<RolesSheet />, 'roles')}>
      <span className="av"><Icon n="shield" /></span>
      <span><b>{t('tm_permsTitle')}</b><small>{t('tm_permsHint').split('. ')[0]}.</small></span><Icon n="r" />
    </button>
  );
}

function RolesSheet() {
  const { t } = useI18n();
  return (
    <>
      <h2>{t('tm_permsTitle')}</h2>
      <div className="perm-info">
        <p className="empty">{t('tm_ownerAll')}</p>
        {PERMS.map((p) => (
          <div className="opt" key={p} style={{ cursor: 'default', gridTemplateColumns: '1fr' }}>
            <span><b>{permName(t, p)}</b><small style={{ display: 'block', color: 'var(--mute)' }}>{t(('perm_' + p + 'S') as 'perm_createS')}</small></span>
          </div>
        ))}
        <div className="cal-only" style={{ marginTop: 10 }}>
          <Icon n="cal" />
          <span><b>{t('role_calendar')}</b><small>{t('tm_calSees')}. {t('tm_calHides')}</small></span>
        </div>
      </div>
    </>
  );
}
