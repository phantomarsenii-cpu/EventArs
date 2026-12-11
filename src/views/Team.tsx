import { useCallback, useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { GoogleButton } from '../components/GoogleButton';
import { ApiError } from '../lib/api';
import { canManage, grantable, ROLES, type Role } from '../lib/roles';
import { dropCompany, switchCompany } from '../lib/sync';
import {
  acceptInvite, createCompany, createInvite, listInvites, listMembers, previewInvite, removeMember, renameCompany, revokeInvite, setRole,
  type Invite, type Member, type NewInvite,
} from '../lib/teams';

const initial = (s: string) => (s.trim().charAt(0) || '?').toUpperCase();
const row = { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' } as const;

/** Раздел «Команда»: компания, участники с ролями, приглашения по ссылке и QR-коду. */
export function Team() {
  const app = useApp();
  const { t } = useI18n();
  return (
    <>
      <div className="hd"><h2>{t('nav_team')}</h2></div>
      {app.invite && <InviteCard token={app.invite} />}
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

/** Приглашение, открытое по ссылке: показать, кто и куда зовёт, и принять (после входа). */
function InviteCard({ token }: { token: string }) {
  const app = useApp();
  const { t } = useI18n();
  const [info, setInfo] = useState<{ company: string; role: Role; by: string } | null>(null);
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
      app.toast(t('tm_joined', { c: r.name }));
      await app.refreshCompanies();
      setTimeout(() => app.openCompany(r.company), 900);
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.status < 500 && e.status !== 401) { app.dropInvite(); app.toast(t('tm_invBad')); }
      else app.toast(t('tm_err'));
    }
  };
  return (
    <div className="kpi" id="tm-invite" style={{ marginBottom: 14 }}>
      <b style={{ fontSize: 20, whiteSpace: 'normal' }}><Icon n="team" /> {t('tm_inv')}</b>
      {bad ? <small style={{ marginTop: 8, color: 'var(--warn)' }}>{t('tm_invBad')}</small>
        : !info ? <small style={{ marginTop: 8 }}>{t('tm_invChecking')}</small>
        : <small style={{ marginTop: 8, fontSize: 16, color: 'var(--ink)' }}>{t('tm_invText', { by: info.by || '—', c: info.company, r: t(('role_' + info.role) as 'role_owner') })}</small>}
      {!bad && info && (app.auth ? (
        <div className="acts" style={{ marginTop: 12 }}>
          <button className="btn pri" id="tm-accept" disabled={busy} onClick={accept}><Icon n="check" />{t('tm_accept')}</button>
          <button className="btn ghost" disabled={busy} onClick={app.dropInvite}>{t('tm_decline')}</button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <small style={{ marginBottom: 10 }}>{t('tm_invLogin')}</small>
          {app.loginBusy ? <small>{t('acc_logging')}</small> : <GoogleButton />}
        </div>
      ))}
      {bad && <button className="btn ghost" style={{ marginTop: 10 }} onClick={app.dropInvite}>{t('tm_decline')}</button>}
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
      const [m, i] = await Promise.all([listMembers(cid), app.can.manageTeam ? listInvites(cid) : Promise.resolve([])]);
      setMembers(m); setInvites(i); setErr(false);
    } catch { setErr(true); }
  }, [cid, app.can.manageTeam]);
  useEffect(() => { load(); }, [load]);

  if (!cid) return <p className="empty">{app.companies.length ? t('tm_err') : t('tm_invChecking')}</p>;
  return (
    <>
      <CompanyCard cid={cid} count={members?.length} />
      {app.can.manageTeam && <InviteBlock cid={cid} onDone={load} />}
      <h3 className="sec"><Icon n="users" /> {t('tm_members')}</h3>
      {err && <p className="empty" style={{ color: 'var(--warn)' }}>{t('tm_err')}</p>}
      <div id="tm-members">{members?.map((m) => <MemberRow key={m.id} cid={cid} m={m} onDone={load} />)}</div>
      {app.can.manageTeam && invites.length > 0 && (
        <>
          <h3 className="sec">{t('tm_invites')}</h3>
          {invites.map((i) => (
            <div className="li" key={i.id} data-inv={i.id}>
              <span className="av"><Icon n="qr" /></span>
              <span><b>{t(('role_' + i.role) as 'role_owner')}</b><small>{t('tm_until', { d: new Date(i.expires).toLocaleDateString(app.i18n.loc, { day: 'numeric', month: 'short' }) })}</small></span>
              <button className="chipb" onClick={async () => {
                try { await revokeInvite(cid, i.id); app.toast(t('tm_revoked')); load(); } catch { app.toast(t('tm_err')); }
              }}>{t('tm_revoke')}</button>
            </div>
          ))}
        </>
      )}
      <Companies />
    </>
  );
}

/** Название компании и своя роль; администратор и владелец могут переименовать. */
function CompanyCard({ cid, count }: { cid: string; count?: number }) {
  const app = useApp();
  const { t } = useI18n();
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState('');
  const c = app.company;
  const save = async () => {
    const n = name.trim();
    if (!n) return;
    try { await renameCompany(cid, n); await app.refreshCompanies(); setEdit(false); app.toast(t('tm_renamed')); } catch { app.toast(t('tm_err')); }
  };
  return (
    <div className="kpi" id="tm-company" style={{ marginBottom: 10 }}>
      <small>{t('tm_company')}</small>
      {edit ? (
        <form style={{ marginTop: 6 }} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className="fld"><span>{t('tm_name')}</span><input id="tm-name" value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} /></label>
          <div className="acts" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className="btn pri" type="submit">{t('tm_save')}</button>
            <button className="btn ghost" type="button" onClick={() => setEdit(false)}>{t('cancel')}</button>
          </div>
        </form>
      ) : (
        <>
          <b style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }} id="tm-cname">{c?.name || '—'}</b>
          <small style={{ marginTop: 6 }}>{t('tm_yourRole', { r: t(('role_' + app.role) as 'role_owner') })}{count ? ' · ' + t('tm_members_n', { n: count }) : ''}</small>
          {app.can.manageTeam && (
            <button className="chipb" style={{ marginTop: 10 }} onClick={() => { setName(c?.name || ''); setEdit(true); }}><Icon n="edit" /> {t('tm_rename')}</button>
          )}
        </>
      )}
    </div>
  );
}

/** Кнопки «Пригласить как …» — по одной на каждую роль, которую можно выдать. */
function InviteBlock({ cid, onDone }: { cid: string; onDone: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const make = async (role: Role) => {
    setBusy(true);
    try {
      const inv = await createInvite(cid, role);
      app.openSheet(<InviteSheet inv={inv} />, 'invite');
      onDone();
    } catch { app.toast(t('tm_err')); }
    setBusy(false);
  };
  return (
    <>
      <h3 className="sec"><Icon n="plus" /> {t('tm_invite')}</h3>
      <p className="empty">{t('tm_info')}</p>
      <div className="acts" style={{ gridTemplateColumns: '1fr', marginBottom: 6 }}>
        {grantable(app.role).map((r) => (
          <button key={r} className={r === 'manager' ? 'btn pri' : 'btn ghost'} data-role={r} disabled={busy} onClick={() => make(r)}>
            <Icon n="qr" />{t('tm_inviteAs', { r: t(('role_' + r) as 'role_owner') })}
          </button>
        ))}
      </div>
    </>
  );
}

/** Готовое приглашение: QR-код, ссылка, «Поделиться». */
function InviteSheet({ inv }: { inv: NewInvite }) {
  const app = useApp();
  const { t } = useI18n();
  const svg = renderSVG(inv.url, { border: 2 });
  const rname = t(('role_' + inv.role) as 'role_owner');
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

/** Участник: роль (меняется, если есть права), удаление в два нажатия; себе — «Выйти из компании». */
function MemberRow({ cid, m, onDone }: { cid: string; m: Member; onDone: () => void }) {
  const app = useApp();
  const { t } = useI18n();
  const [arm, setArm] = useState(false);
  const manage = !m.me && canManage(app.role, m.role);
  const leave = m.me && m.role !== 'owner';
  const name = m.name || m.email;
  const rl = (r: Role) => t(('role_' + r) as 'role_owner');
  const act = async () => {
    if (!arm) return setArm(true);
    try {
      await removeMember(cid, m.id);
      if (m.me) {
        app.toast(t('tm_left'));
        await dropCompany(cid);
        setTimeout(() => switchCompany(null), 600);
      } else { app.toast(t('tm_removed')); setArm(false); onDone(); }
    } catch { app.toast(t('tm_err')); }
  };
  return (
    <div className="kpi" data-member={m.id} style={{ marginBottom: 8, padding: '12px 14px' }}>
      <div style={{ ...row, flexWrap: 'nowrap' }}>
        <span style={{ width: 42, height: 42, flex: 'none', borderRadius: 14, background: 'var(--grad)', color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 800 }}>{initial(name)}</span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <b style={{ fontSize: 16, overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}{m.me && <span className="mute" style={{ fontWeight: 600 }}> · {t('tm_you')}</span>}</b>
          {m.name && <small style={{ overflowWrap: 'anywhere' }}>{m.email}</small>}
        </span>
        {manage ? (
          <select className="chipb" aria-label={rl(m.role)} value={m.role} onChange={async (e) => {
            try { await setRole(cid, m.id, e.target.value as Role); app.toast(t('tm_roleSet')); onDone(); } catch { app.toast(t('tm_err')); }
          }}>
            {[m.role, ...grantable(app.role).filter((r) => r !== m.role)].map((r) => <option key={r} value={r}>{rl(r)}</option>)}
          </select>
        ) : <small style={{ flex: 'none', fontWeight: 700 }}>{rl(m.role)}</small>}
      </div>
      {(manage || leave) && (
        <button className={arm ? 'btn danger' : 'btn ghost'} style={{ marginTop: 10, minHeight: 44 }} onClick={act}>
          <Icon n={m.me ? 'logout' : 'trash'} />{arm ? t(m.me ? 'tm_leaveAsk' : 'tm_removeAsk') : t(m.me ? 'tm_leave' : 'tm_remove')}
        </button>
      )}
    </div>
  );
}

/** Все компании, где состоит пользователь: переключение и создание новой. */
function Companies() {
  const app = useApp();
  const { t } = useI18n();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const cur = app.company?.id;
  const create = async () => {
    const n = name.trim();
    if (!n) return;
    try {
      const r = await createCompany(n);
      await app.refreshCompanies();
      app.openCompany(r.id);
    } catch { app.toast(t('tm_err')); }
  };
  return (
    <>
      <h3 className="sec"><Icon n="venues" /> {t('tm_companies')}</h3>
      <div id="tm-companies">
        {app.companies.map((c) => (
          <button className="li" key={c.id} data-company={c.id} onClick={() => c.id !== cur && app.openCompany(c.id)}>
            <span className="av">{initial(c.name)}</span>
            <span><b>{c.name}</b><small>{t(('role_' + c.role) as 'role_owner')}{c.personal ? ' · ' + t('tm_own') : ''} · {t('tm_members_n', { n: c.members })}</small></span>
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
  const { t } = useI18n();
  return (
    <>
      <h3 className="sec">{t('tm_roles')}</h3>
      {ROLES.map((r) => (
        <div className="opt" key={r} style={{ cursor: 'default', gridTemplateColumns: '1fr' }}>
          <span><b>{t(('role_' + r) as 'role_owner')}</b><small style={{ display: 'block', color: 'var(--mute)' }}>{t(('role_' + r + 'S') as 'role_ownerS')}</small></span>
        </div>
      ))}
    </>
  );
}
