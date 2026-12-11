import { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../state';
import { Icon } from '../components/Icon';
import { adminExtend, adminOverview, adminPayments, adminSetLimit, paymentsCsv, price, type AdminCompany, type AdminOverview } from '../lib/billing';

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
};
const EN: typeof RU = {
  title: 'Admin', on: 'Subscriptions on', off: 'Subscriptions off — full access for everyone', polar: 'Polar connected', noPolar: 'Polar not connected',
  hook: 'payment webhooks set', noHook: 'payment webhooks not set', quarter: 'Sales this quarter', limit: 'Limit', setLimit: 'Change limit',
  csv: 'Sales log (CSV)', thisQ: 'This quarter', prevQ: 'Last quarter', year: 'This year', companies: 'Companies', search: 'Name or email',
  members: 'members', bookings: 'bookings', seen: 'last seen', trialTo: 'trial until', paidTo: 'paid until', m1: '+1 month', y1: '+1 year', t14: '+14 trial days',
  amount: 'Amount (if paid manually)', note: 'Note', done: 'Done', err: 'Failed', near: 'Close to the limit', over: 'Limit exceeded',
  none: 'none', free: 'free', trial: 'trial', active: 'paid', grace: 'payment failed', expired: 'ended',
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
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => adminOverview().then(setOv, () => setErr(true)), []);
  useEffect(() => { load(); }, [load]);
  const date = (t: number | null) => (t ? new Date(t).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }) : L.none);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (ov?.companies || []).filter((c) => !n || c.name.toLowerCase().includes(n) || c.owner.toLowerCase().includes(n));
  }, [ov, q]);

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

  return (
    <>
      <div className="hd"><h2>{L.title}</h2></div>
      <div className="kpi" id="adm-state" style={{ marginBottom: 10 }}>
        <small style={{ color: ov.billing ? 'var(--ok)' : 'var(--warn)', fontSize: 15 }}>{ov.billing ? L.on : L.off}</small>
        <small style={{ marginTop: 6 }}>{ov.polar ? L.polar : L.noPolar} · {ov.webhook ? L.hook : L.noHook} · trial {ov.trialDays}d</small>
      </div>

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
        const n = v == null ? NaN : Number(v.replace(',', '.').replace(/\s/g, ''));
        if (!Number.isFinite(n) || n < 0) return;
        try { await adminSetLimit(Math.round(n * 100), lim.currency); await load(); app.toast(L.done); } catch { app.toast(L.err); }
      }}>{L.setLimit}</button>

      <h3 className="sec"><Icon n="backup" /> {L.csv}</h3>
      <div className="adm-act" style={{ marginBottom: 10 }}>
        <button id="adm-csv" onClick={() => csv(qStart(now), Date.now() + 864e5, 'q')}>{L.thisQ}</button>
        <button onClick={() => csv(qStart(now, 1), qStart(now), 'prev-q')}>{L.prevQ}</button>
        <button onClick={() => csv(new Date(now.getFullYear(), 0, 1).getTime(), Date.now() + 864e5, String(now.getFullYear()))}>{L.year}</button>
      </div>

      <h3 className="sec"><Icon n="team" /> {L.companies} · {ov.companies.length}</h3>
      <input className="srch" type="search" placeholder={L.search} value={q} onChange={(e) => setQ(e.target.value)} />
      {list.map((c) => <Row key={c.id} c={c} L={L} date={date} open={open === c.id} toggle={() => setOpen(open === c.id ? null : c.id)} reload={load} />)}
    </>
  );
}

function Row({ c, L, date, open, toggle, reload }: { c: AdminCompany; L: typeof RU; date: (t: number | null) => string; open: boolean; toggle: () => void; reload: () => Promise<unknown> }) {
  const app = useApp();
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const act = async (b: { months?: number; trialDays?: number }) => {
    const a = Number(amount.replace(',', '.'));
    try {
      await adminExtend(c.id, { ...b, ...(b.months && a > 0 ? { amount: Math.round(a * 100), currency: 'PLN', note: note || undefined } : {}) });
      setAmount(''); setNote('');
      await reload();
      app.toast(L.done);
    } catch { app.toast(L.err); }
  };
  return (
    <div className="adm-row" data-adm={c.id}>
      <button style={{ all: 'unset', cursor: 'pointer', display: 'grid', gap: 4 }} onClick={toggle}>
        <b>{c.name} <span className={'st-' + c.status}>· {L[c.status]}</span></b>
        <small>{c.owner || '—'} · {c.members} {L.members} · {c.bookings} {L.bookings} · {L.seen} {date(c.lastSeen)}</small>
        <small>{L.trialTo} {date(c.trialUntil)} · {L.paidTo} {date(c.paidUntil)}{c.plan ? ' · ' + c.plan : ''}{c.provider ? ' · ' + c.provider : ''}{c.sub ? ' · ' + c.sub : ''}</small>
      </button>
      {open && (
        <>
          <input className="srch" inputMode="decimal" placeholder={L.amount} value={amount} onChange={(e) => setAmount(e.target.value)} />
          <input className="srch" placeholder={L.note} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="adm-act">
            <button data-ext="m1" onClick={() => act({ months: 1 })}>{L.m1}</button>
            <button data-ext="y1" onClick={() => act({ months: 12 })}>{L.y1}</button>
            <button data-ext="t14" onClick={() => act({ trialDays: 14 })}>{L.t14}</button>
          </div>
        </>
      )}
    </div>
  );
}
