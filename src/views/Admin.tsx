import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Chart, type Pt } from '../components/AdminCharts';
import { useApp } from '../state';
import { Icon } from '../components/Icon';
import type { IconName } from '../components/iconPaths';
import { AdminUsers, admSeen, adminUsers, isFresh, More, PAGE, type UsersData } from '../components/AdminUsers';
import { AdminAnnounce } from '../components/AdminAnnounce';
import { srcName } from '../lib/admin';
import { adminExtend, adminHistory, adminOverview, adminPayments, adminRevoke, adminSetLimit, adminStats, adminUndo, paymentsCsv, price, type AdminAction, type AdminCompany, type AdminOverview, type AdminStats } from '../lib/billing';

/*
 * Админка разработчика (#admin): компании и подписки, ручное продление, журнал платежей, сумма за квартал.
 * Видна только тем, чей email указан на сервере в ADMIN_EMAILS (остальным сервер отвечает 404).
 * Тексты — по-русски и по-английски (только для разработчика, не в общих словарях).
 */
const RU = {
  title: 'Админка', on: 'Подписки включены', off: 'Подписки выключены — у всех полный доступ', polar: 'Polar подключён', noPolar: 'Polar не подключён',
  hook: 'уведомления об оплате настроены', noHook: 'уведомления об оплате не настроены', quarter: 'Продажи за квартал', limit: 'Лимит', setLimit: 'Изменить лимит',
  csv: 'Журнал продаж (CSV)', thisQ: 'Этот квартал', prevQ: 'Прошлый квартал', year: 'Этот год', companies: 'Компании', search: 'Название или email',
  members: 'участников', bookings: 'броней', seen: 'заходили', trialTo: 'пробный до', paidTo: 'оплачено до', m1: '+1 месяц', y1: '+1 год', t14: '+14 дней пробного',
  amount: 'Сумма (если оплачено вручную)', note: 'Заметка', done: 'Готово', err: 'Не получилось', near: 'Близко к лимиту — пора регистрировать JDG', over: 'Лимит превышен',
  none: 'нет', free: 'бесплатно', trial: 'пробный', active: 'оплачено', grace: 'не прошла оплата', expired: 'закончилась',
  confirm: 'Подтвердите', ok: 'Подтвердить', cancel: 'Отмена', give: 'Выдать', paidNow: 'Оплачено до', trialNow: 'Пробный до', today: 'сегодня', payRec: 'В журнал продаж запишется',
  revoke: 'Отозвать доступ', revokeQ: 'Доступ закончится сейчас — компания сможет только смотреть данные.', refund: 'Вернули деньги? Сумма возврата (необязательно)', refundRec: 'В журнал продаж запишется возврат',
  polarWarn: 'Это подписка через Polar: отмените её и верните деньги в Polar, иначе Polar продлит доступ при следующем списании.',
  history: 'История', noHistory: 'Ручных действий ещё не было', undo: 'Отменить', undone: 'отменено', undoQ: 'Отменить это действие? Доступ вернётся к прежнему сроку', undoPay: 'запись о платеже уберётся из журнала',
  aExtend: 'Выдано', aTrial: 'Пробный период', aRevoke: 'Доступ отозван', pays: 'Платежи', refundW: 'возврат',
  stats: 'Статистика', d30: '30 дней', m6: '6 месяцев', y1r: 'Год', users: 'Пользователи', inPeriod: 'за период', act7: 'Активны за 7 дней', act30: 'Активны за 30 дней',
  comps: 'Компании', teams: 'команд', paying: 'Платят', trials: 'на пробном', bookingsT: 'Броней в облаке', newUsers: 'Новые пользователи', allUsers: 'Всего пользователей', revenue: 'Выручка', noRev: 'Оплат за этот период нет', deleting: 'аккаунтов ждут удаления',
  srcT: 'Откуда пришли новые', noSrc: 'без метки', noSrcHint: 'Метка — по ссылкам apstudiomobile.pl/go/eventars-tt, -ig, -fb, -yt. Записывается с 23.12.2026, при первом входе.', noNew: 'Новых пользователей за период нет', srcWait: 'Пока у всех новых нет метки. Строки TikTok, Instagram, Facebook, YouTube появятся здесь сами, когда кто-то впервые войдёт, придя по ссылке apstudiomobile.pl/go/eventars-tt (-ig, -fb, -yt). Те, кто пришёл до 23.12.2026 или открыл приложение не по ссылке, — «без метки».',
  tOver: 'Обзор', tUsers: 'Аккаунты', tComp: 'Компании', tMsg: 'Сообщения', tSales: 'Продажи', all: 'Все', more: 'Показать ещё', empty: 'Ничего не найдено', newU: 'новых с прошлого захода', open: 'Открыть',
};
const EN: typeof RU = {
  title: 'Admin', on: 'Subscriptions on', off: 'Subscriptions off — full access for everyone', polar: 'Polar connected', noPolar: 'Polar not connected',
  hook: 'payment webhooks set', noHook: 'payment webhooks not set', quarter: 'Sales this quarter', limit: 'Limit', setLimit: 'Change limit',
  csv: 'Sales log (CSV)', thisQ: 'This quarter', prevQ: 'Last quarter', year: 'This year', companies: 'Companies', search: 'Name or email',
  members: 'members', bookings: 'bookings', seen: 'last seen', trialTo: 'trial until', paidTo: 'paid until', m1: '+1 month', y1: '+1 year', t14: '+14 trial days',
  amount: 'Amount (if paid manually)', note: 'Note', done: 'Done', err: 'Failed', near: 'Close to the limit', over: 'Limit exceeded',
  none: 'none', free: 'free', trial: 'trial', active: 'paid', grace: 'payment failed', expired: 'ended',
  confirm: 'Please confirm', ok: 'Confirm', cancel: 'Cancel', give: 'Give', paidNow: 'Paid until', trialNow: 'Trial until', today: 'today', payRec: 'Sales log will record',
  revoke: 'Revoke access', revokeQ: 'Access ends now — the company will only be able to view data.', refund: 'Refunded? Refund amount (optional)', refundRec: 'Sales log will record a refund',
  polarWarn: 'This is a Polar subscription: cancel it and refund in Polar, otherwise Polar renews access on the next charge.',
  history: 'History', noHistory: 'No manual actions yet', undo: 'Undo', undone: 'undone', undoQ: 'Undo this action? Access returns to the previous date', undoPay: 'the payment record is removed from the log',
  aExtend: 'Given', aTrial: 'Trial', aRevoke: 'Access revoked', pays: 'Payments', refundW: 'refund',
  stats: 'Statistics', d30: '30 days', m6: '6 months', y1r: 'Year', users: 'Users', inPeriod: 'in period', act7: 'Active in 7 days', act30: 'Active in 30 days',
  comps: 'Companies', teams: 'teams', paying: 'Paying', trials: 'on trial', bookingsT: 'Bookings in the cloud', newUsers: 'New users', allUsers: 'Total users', revenue: 'Revenue', noRev: 'No payments in this period', deleting: 'accounts pending deletion',
  srcT: 'Where new users came from', noSrc: 'no tag', noSrcHint: 'Tag comes from apstudiomobile.pl/go/eventars-tt, -ig, -fb, -yt links. Recorded since 23 Dec 2026, on first sign-in.', noNew: 'No new users in this period', srcWait: 'No new user has a tag yet. TikTok, Instagram, Facebook, YouTube rows appear here by themselves when someone first signs in after following apstudiomobile.pl/go/eventars-tt (-ig, -fb, -yt). Anyone who came before 23 Dec 2026 or not via a link is “no tag”.',
  tOver: 'Overview', tUsers: 'Accounts', tComp: 'Companies', tMsg: 'Messages', tSales: 'Sales', all: 'All', more: 'Show more', empty: 'Nothing found', newU: 'new since last visit', open: 'Open',
};

export const adminTitle = (lang: string) => (lang === 'ru' || lang === 'uk' ? RU : EN).title;

const qStart = (d: Date, back = 0) => { const q = Math.floor(d.getMonth() / 3) - back; return new Date(d.getFullYear(), q * 3, 1).getTime(); };

export function Admin() {
  const app = useApp();
  const L = app.lang === 'ru' || app.lang === 'uk' ? RU : EN;
  const loc = app.i18n.loc;
  const [ov, setOv] = useState<AdminOverview | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState('');
  const [tab, setTabRaw] = useState<Tab>(() => (sessionStorage.getItem('eventars.admTab') as Tab) || 'over');
  const setTab = (t: Tab) => { setTabRaw(t); sessionStorage.setItem('eventars.admTab', t); document.querySelector('#adm-tabs')?.scrollIntoView({ block: 'nearest' }); };
  const [st, setSt] = useState<CStatus | 'all'>('all');
  const [n, setN] = useState(PAGE);
  const [, bump] = useState(0); // открыли нового — пересчитать «+N»
  useEffect(() => setN(PAGE), [q, st]);
  const [ud, setUd] = useState<UsersData | null>(null);
  const loadUsers = useCallback(() => adminUsers().then((d) => { setUd(d); return d; }, () => undefined), []);
  const load = useCallback(() => adminOverview().then((o) => { setOv(o); return o; }, () => { setErr(true); return undefined; }), []);
  useEffect(() => { load(); loadUsers(); }, [load, loadUsers]);
  const seen = admSeen();
  const date = (t: number | null) => (t ? new Date(t).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }) : L.none);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (ov?.companies || []).filter((c) => (!n || c.name.toLowerCase().includes(n) || c.owner.toLowerCase().includes(n)) && (st === 'all' || c.status === st));
  }, [ov, q, st]);

  if (!app.admin || err) return <><div className="hd"><h2>{L.title}</h2></div><p className="empty">404</p></>;
  if (!ov) return <><div className="hd"><h2>{L.title}</h2></div><p className="empty">…</p></>;

  const lim = ov.quarter.limit;
  const sum = ov.quarter.sums.find((s) => s.currency === lim.currency);
  const share = sum ? sum.amount / Math.max(1, lim.amount) : 0;
  const csv = async (from: number, to: number, name: string) => {
    try {
      const rows = await adminPayments(from, to);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([paymentsCsv(rows)], { type: 'text/csv;charset=utf-8' }));
      a.download = `eventars-sales-${name}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch { app.toast(L.err); }
  };
  const now = new Date();

  const nNew = ud ? ud.users.filter((u) => isFresh(u, seen)).length : 0;
  const statuses = (['trial', 'active', 'grace', 'expired', 'none', 'free'] as CStatus[]).filter((x) => ov.companies.some((c) => c.status === x));
  const tabs: [Tab, IconName, string, ReactNode][] = [
    ['over', 'stats', L.tOver, null],
    ['users', 'users', L.tUsers, nNew > 0 ? <em className="adm-dot">+{nNew}</em> : <i>{ud?.users.length ?? ''}</i>],
    ['comp', 'team', L.tComp, <i>{ov.companies.length}</i>],
    ['msg', 'bell', L.tMsg, null],
    ['sales', 'trend', L.tSales, null],
  ];

  return (
    <>
      <div className="hd"><h2>{L.title}</h2></div>
      <nav className="adm-tabs" id="adm-tabs" role="tablist">
        {tabs.map(([k, ic, label, extra]) => (
          <button key={k} role="tab" data-tab={k} aria-selected={tab === k} onClick={() => setTab(k)}><span className="adm-ti"><Icon n={ic} />{extra}</span><span>{label}</span></button>
        ))}
      </nav>

      {tab === 'over' && (
        <>
          <div className="kpi" id="adm-state" style={{ marginBottom: 10 }}>
            <small style={{ color: ov.billing ? 'var(--ok)' : 'var(--warn)', fontSize: 15 }}>{ov.billing ? L.on : L.off}</small>
            <small style={{ marginTop: 6 }}>{ov.polar ? L.polar : L.noPolar} · {ov.webhook ? L.hook : L.noHook} · trial {ov.trialDays}d</small>
          </div>
          {nNew > 0 && (
            <button className="opt adm-go" id="adm-go-new" onClick={() => setTab('users')}>
              <Icon n="users" /><span><b>+{nNew} {L.newU}</b><small>{L.open} → {L.tUsers}</small></span><Icon n="r" />
            </button>
          )}
          <Stats L={L} loc={loc} cur={ov.quarter.limit.currency} go={setTab} />
        </>
      )}

      {tab === 'users' && <AdminUsers d={ud} setD={setUd} load={loadUsers} onChange={load} onSeen={() => bump((n) => n + 1)} />}

      {tab === 'comp' && (
        <>
          <h3 className="sec"><Icon n="team" /> {L.companies} · {ov.companies.length}</h3>
          <input className="srch" type="search" id="adm-csearch" placeholder={L.search} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="adm-chips">
            <button className={st === 'all' ? 'pri' : ''} onClick={() => setSt('all')}>{L.all} · {ov.companies.length}</button>
            {statuses.map((x) => <button key={x} data-st={x} className={st === x ? 'pri' : ''} onClick={() => setSt(x)}>{L[x]} · {ov.companies.filter((c) => c.status === x).length}</button>)}
          </div>
          {!list.length && <p className="empty">{L.empty}</p>}
          {/* короткие строки; продление, отзыв и история — в окне компании */}
          <div className="vlist">
            {list.slice(0, n).map((c) => (
              <button key={c.id} className="li adm-li" data-adm={c.id} onClick={() => app.openSheet(<CompanySheet id={c.id} init={c} L={L} date={date} load={load} />, 'adm-co')}>
                <span className="av"><Icon n="team" /></span>
                <span><b>{c.name}</b><small>{c.owner || '—'} · {c.bookings} {L.bookings}</small></span>
                <span className={'adm-tag st-' + c.status}>{L[c.status]}</span>
              </button>
            ))}
          </div>
          <More left={list.length - n} onMore={() => setN(n + PAGE)} L={L} />
        </>
      )}

      {tab === 'msg' && <AdminAnnounce />}

      {tab === 'sales' && (
        <>
          <h3 className="sec"><Icon n="trend" /> {L.quarter}</h3>
          <div className="kpi" id="adm-q" style={{ marginBottom: 10 }}>
            {ov.quarter.sums.length ? ov.quarter.sums.map((s) => <b key={s.currency}>{price(s.amount, s.currency, loc)} <small style={{ display: 'inline' }}>· {s.n}</small></b>) : <b>0</b>}
            <small style={{ marginTop: 6 }}>{L.limit}: {price(lim.amount, lim.currency, loc)} · {Math.round(share * 100)}%</small>
            <div style={{ height: 8, borderRadius: 8, background: 'var(--line)', marginTop: 8, overflow: 'hidden' }}>
              <div style={{ width: Math.min(100, share * 100) + '%', height: '100%', background: share >= 1 ? 'var(--bad)' : share >= 0.8 ? 'var(--warn)' : 'var(--grad)' }} />
            </div>
            {share >= 0.8 && <small style={{ marginTop: 6, color: share >= 1 ? 'var(--bad)' : 'var(--warn)' }}>{share >= 1 ? L.over : L.near}</small>}
          </div>
          <button className="btn ghost" style={{ marginBottom: 10 }} onClick={async () => {
            const v = prompt(L.limit + ' (' + lim.currency + ')', String(lim.amount / 100));
            const x = v == null ? NaN : Number(v.replace(',', '.').replace(/\s/g, ''));
            if (!Number.isFinite(x) || x < 0) return;
            try { await adminSetLimit(Math.round(x * 100), lim.currency); await load(); app.toast(L.done); } catch { app.toast(L.err); }
          }}>{L.setLimit}</button>

          <h3 className="sec"><Icon n="backup" /> {L.csv}</h3>
          <div className="vlist">
            {([['adm-csv', L.thisQ, qStart(now), Date.now() + 864e5, 'q'], ['adm-csv-p', L.prevQ, qStart(now, 1), qStart(now), 'prev-q'],
              ['adm-csv-y', L.year, new Date(now.getFullYear(), 0, 1).getTime(), Date.now() + 864e5, String(now.getFullYear())]] as const).map(([id, label, a, b, nm]) => (
              <button key={id} className="li adm-li" id={id} onClick={() => csv(a, b, nm)}>
                <span className="av"><Icon n="backup" /></span><span><b>{label}</b><small>CSV · {new Date(a).toLocaleDateString(loc, { day: 'numeric', month: 'short' })} – {new Date(Math.min(b - 1, Date.now())).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' })}</small></span><Icon n="r" />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );
}

type Tab = 'over' | 'users' | 'comp' | 'msg' | 'sales';
type CStatus = AdminCompany['status'];

type Ask = { kind: 'm1' | 'y1' | 't14' | 'revoke' } | { kind: 'undo'; a: AdminAction };
const addMonths = (t: number, m: number) => { const d = new Date(t); d.setUTCMonth(d.getUTCMonth() + m); return d.getTime(); };

/** Окно компании: после каждого действия берёт свежую запись из перечитанного списка. */
function CompanySheet({ id, init, L, date, load }: { id: string; init: AdminCompany; L: typeof RU; date: (t: number | null) => string; load: () => Promise<AdminOverview | undefined> }) {
  const [c, setC] = useState(init);
  return <Row c={c} L={L} date={date} open sheet toggle={() => {}} reload={async () => { const o = await load(); const nc = o?.companies.find((x) => x.id === id); if (nc) setC(nc); }} />;
}

function Row({ c, L, date, open, toggle, reload, sheet }: { c: AdminCompany; L: typeof RU; date: (t: number | null) => string; open: boolean; toggle: () => void; reload: () => Promise<unknown>; sheet?: boolean }) {
  const app = useApp();
  const loc = app.i18n.loc;
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [refund, setRefund] = useState('');
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [hist, setHist] = useState<Awaited<ReturnType<typeof adminHistory>> | null>(null);
  const loadHist = useCallback(() => adminHistory(c.id).then(setHist, () => setHist({ actions: [], payments: [] })), [c.id]);
  useEffect(() => { if (open) loadHist(); else setAsk(null); }, [open, loadHist]);
  const num = (v: string) => { const a = Number(v.replace(',', '.').replace(/\s/g, '')); return Number.isFinite(a) && a > 0 ? Math.round(a * 100) : 0; };
  const now = Date.now();
  const run = async (f: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try { await f(); setAsk(null); setAmount(''); setNote(''); setRefund(''); await Promise.all([reload(), loadHist()]); app.toast(L.done); } catch { app.toast(L.err); } finally { setBusy(false); }
  };
  const confirm = () => {
    if (!ask) return;
    if (ask.kind === 'm1' || ask.kind === 'y1') {
      const a = num(amount);
      return run(() => adminExtend(c.id, { months: ask.kind === 'y1' ? 12 : 1, ...(a ? { amount: a, currency: 'PLN', note: note || undefined } : {}) }));
    }
    if (ask.kind === 't14') return run(() => adminExtend(c.id, { trialDays: 14 }));
    if (ask.kind === 'revoke') { const r = num(refund); return run(() => adminRevoke(c.id, r ? { refund: r, currency: 'PLN', note: note || undefined } : { note: note || undefined })); }
    if (ask.kind === 'undo') { const id = ask.a.id; return run(() => adminUndo(id)); }
  };
  const actName = (a: AdminAction) => a.action === 'revoke' ? L.aRevoke : a.action === 'trial' ? L.aTrial + ' ' + (a.days && a.days > 0 ? '+' : '') + (a.days ?? '') + 'd' : L.aExtend + ' ' + (a.months === 12 ? L.y1 : a.months === 1 ? L.m1 : '+' + (a.months || a.days) );
  // что изменится — показываем до подтверждения
  const preview = () => {
    if (!ask) return null;
    const line = (k: string, a: number | null, b: number | null) => <small>{k}: <b style={{ display: 'inline' }}>{date(a)}</b> → <b style={{ display: 'inline' }}>{b != null && Math.abs(b - now) < 6e4 ? L.today : date(b)}</b></small>;
    if (ask.kind === 'm1' || ask.kind === 'y1') {
      const to = addMonths(Math.max(now, c.paidUntil || 0), ask.kind === 'y1' ? 12 : 1);
      const a = num(amount);
      return <>{line(L.paidNow, c.paidUntil, to)}{a > 0 && <small>{L.payRec}: <b style={{ display: 'inline' }}>{price(a, 'PLN', loc)}</b>{note ? ' · ' + note : ''}</small>}</>;
    }
    if (ask.kind === 't14') return line(L.trialNow, c.trialUntil, now + 14 * 864e5);
    if (ask.kind === 'revoke') {
      const r = num(refund);
      return <>
        <small>{L.revokeQ}</small>
        {c.paidUntil && c.paidUntil > now ? line(L.paidNow, c.paidUntil, now) : null}
        {c.trialUntil && c.trialUntil > now ? line(L.trialNow, c.trialUntil, now) : null}
        {c.provider === 'polar' && (c.sub === 'active' || c.sub === 'canceling') && <small style={{ color: 'var(--warn)' }}>{L.polarWarn}</small>}
        <input className="srch" id="adm-refund" inputMode="decimal" placeholder={L.refund} value={refund} onChange={(e) => setRefund(e.target.value)} style={{ marginTop: 6 }} />
        {r > 0 && <small>{L.refundRec}: <b style={{ display: 'inline' }}>−{price(r, 'PLN', loc)}</b></small>}
      </>;
    }
    if (ask.kind !== 'undo') return null;
    const a = ask.a;
    return <>
      <small>{L.undoQ}{a.amount ? ', ' + L.undoPay : ''}.</small>
      <small><b style={{ display: 'inline' }}>{actName(a)}</b> · {date(a.created)}</small>
      {a.before.paid_until !== a.after.paid_until && line(L.paidNow, c.paidUntil, a.before.paid_until)}
      {a.before.trial_until !== a.after.trial_until && line(L.trialNow, c.trialUntil, a.before.trial_until)}
    </>;
  };
  const title = ask ? (ask.kind === 'undo' ? L.undo : ask.kind === 'revoke' ? L.revoke : L.give + ' ' + (ask.kind === 'm1' ? L.m1 : ask.kind === 'y1' ? L.y1 : L.t14)) : '';
  return (
    <div className={'adm-row' + (sheet ? ' adm-sheet' : '')} data-adm={c.id}>
      {sheet && <h2>{c.name} <span className={'st-' + c.status} style={{ fontSize: '.6em' }}>· {L[c.status]}</span></h2>}
      {sheet && <small>{c.owner || '—'} · {c.members} {L.members} · {c.bookings} {L.bookings} · {L.seen} {date(c.lastSeen)}</small>}
      {!sheet && (
      <button className="adm-rh" aria-expanded={open} onClick={toggle}>
        <b>{c.name} <span className={'st-' + c.status}>· {L[c.status]}</span></b>
        <small>{c.owner || '—'} · {c.members} {L.members} · {c.bookings} {L.bookings} · {L.seen} {date(c.lastSeen)}</small>
      </button>
      )}
      {open && (
        <>
          <small>{L.trialTo} {date(c.trialUntil)} · {L.paidTo} {date(c.paidUntil)}{c.plan ? ' · ' + c.plan : ''}{c.provider ? ' · ' + c.provider : ''}{c.sub ? ' · ' + c.sub : ''}</small>
          {ask ? (
            <div className="adm-ask" id="adm-ask">
              <b>{L.confirm}: {title}</b>
              <small>«{c.name}» · {c.owner || '—'}</small>
              {preview()}
              <div className="adm-act">
                <button className="pri" id="adm-ok" disabled={busy} onClick={confirm}>{L.ok}</button>
                <button id="adm-no" disabled={busy} onClick={() => setAsk(null)}>{L.cancel}</button>
              </div>
            </div>
          ) : (
            <>
              <input className="srch" inputMode="decimal" placeholder={L.amount} value={amount} onChange={(e) => setAmount(e.target.value)} />
              <input className="srch" placeholder={L.note} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="adm-act">
                <button data-ext="m1" onClick={() => setAsk({ kind: 'm1' })}>{L.m1}</button>
                <button data-ext="y1" onClick={() => setAsk({ kind: 'y1' })}>{L.y1}</button>
                <button data-ext="t14" onClick={() => setAsk({ kind: 't14' })}>{L.t14}</button>
                <button data-ext="revoke" className="danger" onClick={() => setAsk({ kind: 'revoke' })}>{L.revoke}</button>
              </div>
            </>
          )}
          <small style={{ marginTop: 8, fontWeight: 700, color: 'var(--ink)' }}>{L.history}</small>
          <div className="adm-hist" data-hist={c.id}>
            {!hist ? <small>…</small> : !hist.actions.length && !hist.payments.length ? <small>{L.noHistory}</small> : null}
            {hist?.actions.map((a) => (
              <div key={a.id} className={'adm-h' + (a.undone ? ' off' : '')} data-act={a.id}>
                <span><b>{actName(a)}</b>{a.amount ? ' · ' + (a.action === 'revoke' ? L.refundW + ' −' : '') + price(a.amount, a.currency || 'PLN', loc) : ''}{a.note ? ' · ' + a.note : ''}<small>{date(a.created)}{a.undone ? ' · ' + L.undone : ''}</small></span>
                {!a.undone && !ask && <button onClick={() => setAsk({ kind: 'undo', a })}>{L.undo}</button>}
              </div>
            ))}
            {!!hist?.payments.length && <small style={{ marginTop: 4 }}>{L.pays}: {hist.payments.map((p) => `${date(p.created)} ${p.amount < 0 ? '−' : ''}${price(Math.abs(p.amount), p.currency, loc)} (${p.provider})`).join(' · ')}</small>}
          </div>
        </>
      )}
    </div>
  );
}

// ---------- статистика ----------

type Range = 'd30' | 'm6' | 'y1r';
const DAY = 864e5;

/** Разбить дневные ряды на столбцы: 30 дней по дням, полгода по неделям, год по месяцам. */
function buckets(st: AdminStats, range: Range, loc: string) {
  const today = Math.floor(st.now / DAY);
  const out: { from: number; to: number; label: string }[] = [];
  if (range === 'd30') for (let d = today - 29; d <= today; d++) out.push({ from: d, to: d + 1, label: new Date(d * DAY).toLocaleDateString(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' }) });
  else if (range === 'm6') for (let k = 25; k >= 0; k--) { const to = today + 1 - k * 7; out.push({ from: to - 7, to, label: new Date((to - 7) * DAY).toLocaleDateString(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' }) }); }
  else {
    const n = new Date(st.now);
    for (let k = 11; k >= 0; k--) {
      const a = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - k, 1), b = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - k + 1, 1);
      out.push({ from: a / DAY, to: b / DAY, label: new Date(a).toLocaleDateString(loc, { month: 'short', year: '2-digit', timeZone: 'UTC' }) });
    }
  }
  return out;
}

function Stats({ L, loc, cur, go }: { L: typeof RU; loc: string; cur: string; go: (t: Tab) => void }) {
  const [st, setSt] = useState<AdminStats | null>(null);
  const [ch, setCh] = useState<'new' | 'all' | 'rev'>('new');
  const [range, setRange] = useState<Range>('d30');
  useEffect(() => { adminStats().then(setSt, () => {}); }, []);
  const view = useMemo(() => {
    if (!st) return null;
    const bs = buckets(st, range, loc);
    const sum = (rows: { d: number; n: number }[], a: number, b: number) => rows.reduce((s, r) => (r.d >= a && r.d < b ? s + r.n : s), 0);
    const before = st.base.users + sum(st.users, 0, bs[0].from);
    let acc = before;
    const newU: Pt[] = [], allU: Pt[] = [], rev: Pt[] = [];
    const pay = st.payments.filter((p) => p.currency === cur);
    for (const b of bs) {
      const n = sum(st.users, b.from, b.to);
      acc += n;
      newU.push({ label: b.label, v: n });
      allU.push({ label: b.label, v: acc });
      rev.push({ label: b.label, v: sum(pay, b.from, b.to) / 100 });
    }
    const from = bs[0].from, to = bs[bs.length - 1].to, bySrc = new Map<string, number>();
    for (const r of st.sources || []) if (r.d >= from && r.d < to) bySrc.set(r.src, (bySrc.get(r.src) || 0) + r.n);
    const src = [...bySrc].sort((a, b) => (a[0] === '') !== (b[0] === '') ? (a[0] === '' ? 1 : -1) : b[1] - a[1]);
    return { newU, allU, rev, src, added: acc - before, revTotal: rev.reduce((s, p) => s + p.v, 0) };
  }, [st, range, loc, cur]);
  if (!st || !view) return <><h3 className="sec"><Icon n="stats" /> {L.stats}</h3><p className="empty">…</p></>;
  const t = st.totals;
  const nf = (n: number) => n.toLocaleString(loc);
  const money = (v: number) => price(Math.round(v * 100), cur, loc);
  return (
    <section id="adm-stats">
      <h3 className="sec"><Icon n="stats" /> {L.stats}</h3>
      <div className="adm-range" role="tablist">
        {(['d30', 'm6', 'y1r'] as Range[]).map((r) => <button key={r} role="tab" aria-selected={range === r} data-range={r} onClick={() => setRange(r)}>{L[r]}</button>)}
      </div>
      <div className="adm-tiles">
        <button className="kpi adm-tile" onClick={() => go('users')}><small>{L.users}</small><b id="st-users">{nf(t.users)}</b><small style={{ color: view.added ? 'var(--ok)' : undefined }}>+{nf(view.added)} {L.inPeriod}</small></button>
        <div className="kpi"><small>{L.act7}</small><b>{nf(t.active7)}</b><small>{L.act30}: {nf(t.active30)}</small></div>
        <button className="kpi adm-tile" onClick={() => go('comp')}><small>{L.comps}</small><b>{nf(t.companies)}</b><small>{nf(t.teams)} {L.teams}</small></button>
        <button className="kpi adm-tile" onClick={() => go('comp')}><small>{L.paying}</small><b>{nf(t.paying)}</b><small>{nf(t.trial)} {L.trials}</small></button>
        <div className="kpi"><small>{L.bookingsT}</small><b>{nf(t.bookings)}</b>{t.deleting > 0 ? <small>{t.deleting} {L.deleting}</small> : <small>&nbsp;</small>}</div>
        <button className="kpi adm-tile" onClick={() => go('sales')}><small>{L.revenue}</small><b>{money(view.revTotal)}</b><small>{L.inPeriod}</small></button>
      </div>
      <div className="kpi adm-chart">
        <div className="adm-chips adm-chs" role="tablist">
          {([['new', L.newUsers], ['all', L.allUsers], ['rev', L.revenue + ' (' + cur + ')']] as const).map(([k, l]) => <button key={k} role="tab" data-ch={k} className={ch === k ? 'pri' : ''} onClick={() => setCh(k)}>{l}</button>)}
        </div>
        {ch === 'new' && <Chart id="ch-new" kind="bars" pts={view.newU} fmt={nf} int />}
        {ch === 'all' && <Chart id="ch-all" kind="line" pts={view.allU} fmt={nf} int />}
        {ch === 'rev' && (view.rev.some((p) => p.v !== 0) ? <Chart id="ch-rev" kind="bars" pts={view.rev} fmt={money} /> : <p className="empty" style={{ margin: '10px 0 4px' }}>{L.noRev}</p>)}
      </div>
      <div className="kpi adm-src" id="adm-src">
        <small>{L.srcT} · {L[range]}</small>
        {view.src.length ? view.src.map(([k, n]) => (
          <div className="adm-src-row" key={k || '-'} data-src={k}>
            <span>{k ? srcName(k) : L.noSrc}</span>
            <i style={{ width: Math.max(4, Math.round((n / Math.max(...view.src.map((x) => x[1]))) * 100)) + '%' }} className={k ? '' : 'none'} />
            <b>{nf(n)}</b>
          </div>
        )) : <p className="empty" style={{ margin: '6px 0 2px' }}>{L.noNew}</p>}
        <small className="adm-src-hint">{view.src.length && view.src.every(([k]) => !k) ? L.srcWait : L.noSrcHint}</small>
      </div>
    </section>
  );
}
