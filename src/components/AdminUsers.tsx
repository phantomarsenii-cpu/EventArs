import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../state';
import { Icon } from './Icon';
import { adminDeleteUser, adminNotifyNew, adminUndeleteUser, adminUsers, srcName, type AdminUser } from '../lib/admin';

/*
 * Админка: пользователи. Новые с прошлого захода выделены. Тестовые аккаунты можно удалить —
 * сразу и навсегда или через 14 дней (как «Удалить аккаунт» у пользователя). Себя и других разработчиков удалить нельзя.
 */
const RU = {
  users: 'Пользователи', search: 'Имя или email', all: 'Все', fresh: 'Новые за 7 дней', idle: 'Не заходили 30+ дней', del: 'Ждут удаления', empty: 'Никого',
  newSince: 'новых с прошлого захода', isNew: 'новый', created: 'пришёл', seen: 'заходил', never: 'не заходил', venues: 'залов', bookings: 'броней',
  owned: 'своих компаний', joined: 'в чужих командах', push: 'уведомления включены', adminB: 'разработчик', delAt: 'удалится',
  notify: 'Push мне, когда приходит новый пользователь', notifyHint: 'Уведомление придёт на устройства, где у вас включены уведомления EventArs.', pushOff: 'На этом устройстве уведомления выключены — включите их в «Настройках».',
  remove: 'Удалить аккаунт', later: 'Удалить через 14 дней', nowB: 'Удалить сразу и навсегда', undel: 'Отменить удаление', cancel: 'Отмена',
  q: 'Удалить аккаунт?', lose: 'Из облака удалятся: аккаунт, его компании и все их данные', team: 'Из команд, где он участник, он просто выйдет.',
  laterHint: 'Через 14 дней — как будто пользователь сам нажал «Удалить аккаунт»: если он войдёт за это время, удаление отменится.',
  nowHint: 'Сразу — без возврата. На его устройствах данные останутся (они хранятся и в телефоне).', typeHint: 'Для удаления сразу введите email', done: 'Готово', err: 'Не получилось', more: 'Показать ещё',
};
const EN: typeof RU = {
  users: 'Users', search: 'Name or email', all: 'All', fresh: 'New in 7 days', idle: 'Inactive 30+ days', del: 'Pending deletion', empty: 'No one',
  newSince: 'new since your last visit', isNew: 'new', created: 'joined', seen: 'last seen', never: 'never', venues: 'venues', bookings: 'bookings',
  owned: 'own companies', joined: 'in other teams', push: 'notifications on', adminB: 'developer', delAt: 'deleted on',
  notify: 'Push me when a new user joins', notifyHint: 'Sent to devices where your EventArs notifications are on.', pushOff: 'Notifications are off on this device — turn them on in Settings.',
  remove: 'Delete account', later: 'Delete in 14 days', nowB: 'Delete now, permanently', undel: 'Cancel deletion', cancel: 'Cancel',
  q: 'Delete this account?', lose: 'Removed from the cloud: the account, its companies and all their data', team: 'From teams where they are a member, they simply leave.',
  laterHint: 'In 14 days — as if the user pressed “Delete account”: signing in during that time cancels it.',
  nowHint: 'Now — no way back. Data on their devices stays (it is stored on the phone too).', typeHint: 'To delete now, type the email', done: 'Done', err: 'Failed', more: 'Show more',
};
type F = 'all' | 'fresh' | 'idle' | 'del';
const DAY = 864e5;
export const PAGE = 25;

/** «Показать ещё» для длинных списков. */
export function More({ left, onMore, L }: { left: number; onMore: () => void; L: { more: string } }) {
  if (left <= 0) return null;
  return <button className="btn ghost adm-more" onClick={onMore}>{L.more} · {left}</button>;
}

export type UsersData = { users: AdminUser[]; notifyNew: boolean };
/** Время прошлого захода в админку на этом устройстве (для «новых с прошлого захода»). Читается один раз за запуск. */
let seenOnce: number | null = null;
export const admSeen = () => {
  if (seenOnce == null) { seenOnce = Number(localStorage.getItem('eventars.admSeen')) || 0; localStorage.setItem('eventars.admSeen', String(Date.now())); }
  return seenOnce;
};
/** Новые, которых уже открыли, — без метки «новый» (запоминается на этом устройстве). */
const VK = 'eventars.admViewed';
const viewed = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(VK) || '[]') as string[]; } catch { return []; } })());
export const markViewed = (id: string) => { if (viewed.has(id)) return; viewed.add(id); try { localStorage.setItem(VK, JSON.stringify([...viewed].slice(-500))); } catch { /* ignore */ } };
/** Новый с прошлого захода и ещё не открыт. */
export const isFresh = (u: { id: string; created: number }, seen: number) => !!seen && u.created > seen && !viewed.has(u.id);
export const usersLang = (lang: string) => (lang === 'ru' || lang === 'uk' ? RU : EN);
export { adminUsers };

export function AdminUsers({ d, setD, load, onChange, onSeen }: { d: UsersData | null; setD: (d: UsersData) => void; load: () => Promise<UsersData | undefined>; onChange: () => void; onSeen: () => void }) {
  const app = useApp();
  const L = app.lang === 'ru' || app.lang === 'uk' ? RU : EN;
  const loc = app.i18n.loc;
  const [q, setQ] = useState('');
  const [f, setF] = useState<F>('all');
  const [n, setN] = useState(PAGE);
  useEffect(() => setN(PAGE), [q, f]);
  const seen = admSeen();
  const now = Date.now();
  const date = (t: number | null) => (t ? new Date(t).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }) : L.never);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (d?.users || []).filter((u) => (!n || u.email.toLowerCase().includes(n) || u.name.toLowerCase().includes(n))
      && (f === 'all' || (f === 'fresh' && now - u.created < 7 * DAY) || (f === 'idle' && now - (u.lastSeen || u.created) > 30 * DAY) || (f === 'del' && !!u.deleteAt)));
  }, [d, q, f]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <p className="empty">…</p>;
  const nNew = d.users.filter((u) => isFresh(u, seen)).length;
  const cnt = (x: F) => d.users.filter((u) => x === 'all' || (x === 'fresh' && now - u.created < 7 * DAY) || (x === 'idle' && now - (u.lastSeen || u.created) > 30 * DAY) || (x === 'del' && !!u.deleteAt)).length;

  return (
    <>
      <h3 className="sec" id="adm-users"><Icon n="users" /> {L.users} · {d.users.length}{nNew > 0 && <span className="adm-new"> +{nNew} {L.newSince}</span>}</h3>
      <label className="adm-sw adm-sw-s">
        <input type="checkbox" id="adm-notify" checked={d.notifyNew} onChange={async (e) => {
          const on = e.target.checked;
          setD({ ...d, notifyNew: on });
          try { await adminNotifyNew(on); } catch { app.toast(L.err); load(); }
        }} />
        <span><b>{L.notify}</b>{!app.pushOn && <small>{L.pushOff}</small>}</span>
      </label>
      <input className="srch" type="search" id="adm-usearch" placeholder={L.search} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="adm-chips">
        {(['all', 'fresh', 'idle', 'del'] as F[]).map((x) => <button key={x} data-f={x} className={f === x ? 'pri' : ''} onClick={() => setF(x)}>{L[x]} · {cnt(x)}</button>)}
      </div>
      {!list.length && <p className="empty">{L.empty}</p>}
      {/* короткие строки; подробности и удаление — в окне пользователя (поверх, «Назад» возвращает к списку) */}
      <div className="vlist">
        {list.slice(0, n).map((u) => {
          const fresh = isFresh(u, seen);
          const tag = u.deleteAt ? <span className="adm-tag bad">{L.delAt} {date(u.deleteAt)}</span> : fresh ? <span className="adm-tag new">{L.isNew}</span>
            : u.admin ? <span className="adm-tag">{L.adminB}</span> : u.src ? <span className="adm-tag src" data-src={u.src}>{srcName(u.src)}</span> : <Icon n="r" />;
          return (
            <button key={u.id} className={'li adm-li' + (fresh ? ' fresh' : '')} data-user={u.id}
              onClick={() => { markViewed(u.id); onSeen(); app.openSheet(<UserSheet id={u.id} init={u} L={L} date={date} fresh={fresh} load={load} onChange={onChange} />, 'adm-user'); }}>
              <span className="av">{(u.name || u.email || '?').split(/[\s@.]+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase()}</span>
              <span><b>{u.name || u.email || u.id}</b><small>{u.email || '—'} · {L.created} {date(u.created)}</small></span>
              {tag}
            </button>
          );
        })}
      </div>
      <More left={list.length - n} onMore={() => setN(n + PAGE)} L={L} />
    </>
  );
}

/** Окно пользователя: данные свежие после каждого действия (список перечитывается, окно берёт запись оттуда). */
function UserSheet({ id, init, L, date, fresh, load, onChange }: { id: string; init: AdminUser; L: typeof RU; date: (t: number | null) => string; fresh: boolean; load: () => Promise<UsersData | undefined>; onChange: () => void }) {
  const [u, setU] = useState(init);
  return <User u={u} L={L} date={date} fresh={fresh} open sheet toggle={() => {}}
    reload={async () => { const d = await load(); onChange(); const nu = d?.users.find((x) => x.id === id); if (nu) setU(nu); }} />;
}

function User({ u, L, date, fresh, open, toggle, reload, sheet }: { u: AdminUser; L: typeof RU; date: (t: number | null) => string; fresh: boolean; open: boolean; toggle: () => void; reload: () => Promise<void>; sheet?: boolean }) {
  const app = useApp();
  const [ask, setAsk] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setAsk(false); setTyped(''); } }, [open]);
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await f(); app.toast(L.done); await reload(); } catch { app.toast(L.err); } finally { setBusy(false); }
  };
  const canNow = typed.trim().toLowerCase() === (u.email || u.id).toLowerCase();
  return (
    <div className={'adm-row' + (fresh ? ' fresh' : '') + (sheet ? ' adm-sheet' : '')} data-user={u.id}>
      {sheet ? <h2>{u.name || u.email || u.id}</h2> : null}
      {!sheet && (
      <button className="adm-rh" aria-expanded={open} onClick={toggle}>
        <b>{u.name || u.email || u.id}
          {fresh && <span className="adm-tag new">{L.isNew}</span>}
          {u.admin && <span className="adm-tag">{L.adminB}</span>}
          {u.src && <span className="adm-tag src" data-src={u.src}>{srcName(u.src)}</span>}
          {u.deleteAt && <span className="adm-tag bad">{L.delAt} {date(u.deleteAt)}</span>}
        </b>
        <small>{u.email || '—'} · {L.created} {date(u.created)}</small>
      </button>
      )}
      {sheet && <p className="adm-tags">{fresh && <span className="adm-tag new">{L.isNew}</span>}{u.admin && <span className="adm-tag">{L.adminB}</span>}{u.src && <span className="adm-tag src" data-src={u.src}>{srcName(u.src)}</span>}{u.deleteAt && <span className="adm-tag bad">{L.delAt} {date(u.deleteAt)}</span>}</p>}
      {sheet && <small>{u.email || '—'} · {L.created} {date(u.created)}</small>}
      {open && <small>{L.seen} {date(u.lastSeen)} · {L.venues}: {u.venues} · {L.bookings}: {u.bookings}{u.joined ? ` · ${L.joined}: ${u.joined}` : ''}{u.devices ? ' · ' + L.push : ''}</small>}
      {open && !u.admin && (
        u.deleteAt ? (
          <div className="adm-act"><button id="adm-undel" disabled={busy} onClick={() => run(() => adminUndeleteUser(u.id))}>{L.undel}</button></div>
        ) : !ask ? (
          <div className="adm-act"><button className="danger" id="adm-del" onClick={() => setAsk(true)}><Icon n="trash" /> {L.remove}</button></div>
        ) : (
          <div className="adm-ask" id="adm-uask">
            <b>{L.q}</b>
            <small>«{u.name || u.email}» · {u.email}</small>
            <small>{L.lose} ({L.owned}: {u.owned} · {L.venues}: {u.venues} · {L.bookings}: {u.bookings}). {L.team}</small>
            <small>{L.laterHint}</small>
            <div className="adm-act"><button id="adm-later" disabled={busy} onClick={() => run(() => adminDeleteUser(u.id, false))}>{L.later}</button><button id="adm-no" onClick={() => setAsk(false)}>{L.cancel}</button></div>
            <small style={{ marginTop: 8 }}>{L.nowHint}</small>
            <input className="srch" id="adm-type" placeholder={L.typeHint + ': ' + (u.email || u.id)} value={typed} onChange={(e) => setTyped(e.target.value)} style={{ margin: '4px 0 0' }} />
            <div className="adm-act"><button className="danger" id="adm-now" disabled={busy || !canNow} onClick={() => run(() => adminDeleteUser(u.id, true))}><Icon n="trash" /> {L.nowB}</button></div>
          </div>
        )
      )}
    </div>
  );
}
