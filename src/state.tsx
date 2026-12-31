import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import * as store from './db/db';
import { browserLang, I18nCtx, isLang, loadLang, makeI18n, notePack, type Lang } from './i18n';
import { autoCurrency, cleanCurrency } from './lib/currency';
import { demoData } from './lib/demo';
import { prefs } from './lib/prefs';
import { monday, range, ymd } from './lib/dates';
import type { Booking, Data, Venue, Wait } from './lib/types';
import { nextAt, NOTIFY_DEFAULT, type NotifySettings } from './lib/notify';
import { checkNow, enableNotifications, notifySupported, registerBackground, unregisterBackground } from './lib/notifier';
import { getAuth, type Auth } from './lib/api';
import { accessLost, completeLogin, deleteCloud as deleteCloud_, dropCompany, loginOnStart, logout as logout_, switchCompany, syncEvents, syncKeys, syncNow, syncState, type SyncState } from './lib/sync';
import { bookingNeeds, can as canOf, isPerm, isRole, PERMS, type Perm, type Role } from './lib/roles';
import { clearInvite, inviteOnStart, listCompanies, setCompanyCurrency, type Company } from './lib/teams';
import { disablePush, enablePush, getDevice, pushSupported, uploadSchedule } from './lib/pushsub';
import { billingOnStart, isAdmin, type Billing } from './lib/billing';
import { extBookings, loadIcal, type IcalState } from './lib/ical';
import { loadAnns, markAnnsRead, type Ann } from './lib/announce';
import { dropSteps, pushStep } from './lib/backstack';
import { guestAsk as askOf, guestPref, setGuestPref, type GuestAsk } from './lib/guest';

export type View = 'cal' | 'stats' | 'venues' | 'clients' | 'settings' | 'account' | 'team' | 'admin';
export const HASH: Record<View, string> = { cal: 'calendar', stats: 'stats', venues: 'venues', clients: 'clients', settings: 'settings', account: 'account', team: 'team', admin: 'admin' };
/** Открытая компания: null — своя (база «eventars»), иначе id компании, куда пригласили (или вторая своя). */
const ACTIVE = store.activeCompanyPref();
const fromHash = (): View => (Object.keys(HASH) as View[]).find((k) => HASH[k] === location.hash.slice(1)) || 'cal';

/* Кнопка и жест «Назад» — как в приложениях. История браузера: внизу Календарь; любой другой раздел —
   одна запись над ним (переходы между разделами её заменяют); открытая панель — ещё одна запись.
   «Назад» закрывает панель, затем возвращает в Календарь, и только из Календаря выходит из приложения. */
interface NavSt { sec?: 1; sheet?: 1 }
interface SheetItem { node: ReactNode; key: string; id: number }
interface SheetSt { node: ReactNode; key: string; open: boolean; stack: SheetItem[] }
let sheetSeq = 0;
const navSt = () => (history.state || {}) as NavSt;
let waitBack: (() => void)[] | null = null;
/** Шаг назад по истории; действия после него ждут, пока браузер его выполнит. */
function navBack(n = 1) {
  if (waitBack) return;
  waitBack = [];
  history.go(-n);
  setTimeout(navFlush, 700); // если шага не было — не ждать вечно
}
function navFlush() { const q = waitBack; waitBack = null; q?.forEach((f) => f()); }
const afterBack = (f: () => void) => { if (waitBack) waitBack.push(f); else f(); };
let navReady = false;
/** Один раз при запуске: раздел по ссылке кладётся над Календарём, чтобы «Назад» вёл на главную. */
function navInit() {
  if (navReady) return;
  navReady = true;
  const st = navSt();
  if (st.sheet) { navBack(); return; } // перезагрузка с открытой панелью: панели уже нет
  const h = location.hash;
  if (fromHash() !== 'cal' && !st.sec) {
    history.replaceState(null, '', location.pathname + location.search + '#calendar');
    history.pushState({ sec: 1 }, '', h);
  }
}

/** Валюта при запуске — до ответа сервера: из сохранённого списка компаний. */
function startCurrency(): string {
  const list = prefs.json<Company[]>('companies', []);
  const c = ACTIVE ? list.find((x) => x.id === ACTIVE) : list.find((x) => x.personal);
  return cleanCurrency(c?.currency) || cleanCurrency(prefs.get('currency')) || autoCurrency();
}

const SYNC_SHOW = 1500;

export interface ToastState { msg: string; undo?: () => void; n: number }

function useApp_() {
  const now = useMemo(() => new Date(), []);
  const R = useMemo(() => range(now), [now]);
  const today = ymd(now);

  // ---- данные (IndexedDB) ----
  const live = useLiveQuery(store.readAll, []);
  const data: Data = live || { venues: [], bookings: [] };
  const ready = !!live;

  // ---- язык ----
  const saved = prefs.get('lang');
  const [langPref, setLangPref] = useState<'auto' | Lang>(isLang(saved) ? saved : 'auto');
  const lang: Lang = langPref === 'auto' ? browserLang() : langPref;
  // валюта: выбранная для компании (кэш списка компаний), иначе своя на устройстве, иначе по региону
  const [currency, setCurrencyS] = useState(() => startCurrency());
  const i18n = useMemo(() => makeI18n(lang, currency), [lang, currency]);
  /** Словарь языка загружается до переключения — интерфейс не мелькает английским. */
  const setLang = useCallback((l: 'auto' | Lang) => {
    loadLang(l === 'auto' ? browserLang() : l).then(() => {
      if (l === 'auto') prefs.del('lang'); else prefs.set('lang', l);
      setLangPref(l);
    });
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = 'EventArs · ' + i18n.t('calTitle');
  }, [lang, i18n]);

  // ---- навигация ----
  const [view, setView] = useState<View>(fromHash);
  const viewRef = useRef(view);
  viewRef.current = view;
  const top = () => { document.getElementById('main')?.scrollTo({ top: 0 }); scrollTo({ top: 0 }); }; // на Android прокручивается сама страница (lib/pageScroll)
  const go = useCallback((v: View) => {
    // переход в другой раздел закрывает открытую панель
    if (v !== viewRef.current && navSt().sheet) { setSheet((s) => ({ ...s, open: false })); navBack(dropSteps() + 1); }
    afterBack(() => {
      const h = '#' + HASH[v];
      const st = navSt();
      if (v === 'cal') {
        if (st.sec) navBack(); // Календарь лежит под разделом — просто шаг назад
        else if (location.hash !== h) history.replaceState(null, '', h);
      } else if (location.hash !== h || !st.sec) {
        if (st.sec) history.replaceState({ sec: 1 }, '', h);
        else history.pushState({ sec: 1 }, '', h);
      }
      setView(v);
      top();
    });
  }, []);
  useEffect(() => {
    navInit();
    const pop = () => {
      setView(fromHash());
      if (!navSt().sheet) { dropSteps(); setSheet((s) => (s.open ? { ...s, open: false } : s)); }
      navFlush();
    };
    const hash = () => { setView(fromHash()); top(); };
    addEventListener('popstate', pop);
    addEventListener('hashchange', hash);
    return () => { removeEventListener('popstate', pop); removeEventListener('hashchange', hash); };
  }, []);

  // ---- календарь ----
  const [cur, setCurRaw] = useState(R.y0 * 12 + now.getMonth());
  const [wk, setWk] = useState(() => monday(now));
  const [mode, setModeRaw] = useState<'month' | 'week'>(prefs.get('mode') === 'week' ? 'week' : 'month');
  const [selD, setSelD] = useState(today);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const dir = useRef(0);
  const setCur = useCallback((n: number, d = 0) => { dir.current = d; setCurRaw(Math.min(R.maxI, Math.max(R.minI, n))); }, [R]);
  const setMode = useCallback((m: 'month' | 'week') => { prefs.set('mode', m); setModeRaw(m); }, []);
  const toggleSel = useCallback((id: string) => {
    setSel((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }, []);
  useEffect(() => { if (sel.size && sel.size >= data.venues.length) setSel(new Set()); }, [sel, data.venues.length]);

  // ---- нижняя панель (sheet) ----
  // панели стопкой: панель, открытая из панели, ложится сверху; «Назад» возвращает к предыдущей
  const [sheet, setSheet] = useState<SheetSt>({ node: null, key: '', open: false, stack: [] });
  const canRef = useRef(canOf('owner', PERMS));
  /** Без входа: почему форма новой брони не открылась (показывает components/Guest.tsx). */
  const [guestAsk, setGuestAsk] = useState<{ n: number; why: GuestAsk } | null>(null);
  const guestWhy = useRef<GuestAsk | null>(null);
  const toastRef = useRef<(m: string) => void>(() => {});
  const denyRef = useRef<'noRights' | 'sub_readOnly'>('noRights');
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const openSheet = useCallback((node: ReactNode, key = '', mode: 'push' | 'replace' = 'push') => {
    // формы редактирования открываются только при наличии прав
    const c = canRef.current;
    if ((key === 'form-new' && !c.create) || (key === 'form' && !c.edit) || (key === 'venue' && !c.venues)) return toastRef.current(denyRef.current);
    if (key === 'form-new' && guestWhy.current) { const why = guestWhy.current; return setGuestAsk((p) => ({ n: (p?.n || 0) + 1, why })); }
    afterBack(() => {
      const it = { node, key, id: ++sheetSeq };
      // панель — отдельная запись в истории: «Назад» закрывает её, а не приложение
      if (!navSt().sheet || !sheetRef.current.open) {
        if (!navSt().sheet) history.pushState({ ...navSt(), sheet: 1 }, '', location.href);
        dropSteps();
        setSheet({ node, key, open: true, stack: [it] });
        return;
      }
      if (mode === 'replace') { setSheet((s) => { const st = [...s.stack.slice(0, -1), it]; return { node, key, open: true, stack: st }; }); return; }
      pushStep(() => setSheet((s) => {
        const st = s.stack.slice(0, -1), top = st[st.length - 1];
        return top ? { node: top.node, key: top.key, open: true, stack: st } : { ...s, open: false };
      }));
      setSheet((s) => ({ node, key, open: true, stack: [...s.stack, it] }));
    });
  }, []);
  /** Вернуться к предыдущей панели; если её нет — показать fallback вместо текущей. */
  const sheetBack = useCallback((fallback?: ReactNode, key = '') => {
    if (sheetRef.current.stack.length > 1) history.back();
    else if (fallback) openSheet(fallback, key, 'replace');
    else closeSheetRef.current();
  }, [openSheet]);
  const closeSheetRef = useRef(() => {});
  const closeSheet = useCallback(() => {
    setSheet((s) => (s.open ? { ...s, open: false } : s));
    const n = dropSteps();
    if (navSt().sheet) navBack(n + 1);
  }, []);
  closeSheetRef.current = closeSheet;

  // ---- всплывающие сообщения ----
  const [toastS, setToast] = useState<ToastState | null>(null);
  const toast = useCallback((msg: string, undo?: () => void) => setToast((p) => ({ msg, undo, n: (p?.n || 0) + 1 })), []);
  toastRef.current = (k: string) => toast(i18n.t(k as 'noRights'));

  // ---- аккаунт и облако ----
  const [auth, setAuth] = useState<Auth | null>(null);
  /** Вход прочитан из базы устройства. До этого неизвестно, вошёл ли человек, — окно входа не показываем. */
  const [authKnown, setAuthKnown] = useState(false);
  const [sync, setSync] = useState<SyncState>(syncState());
  const [loginBusy, setLoginBusy] = useState(!!loginOnStart.code);
  // начало без аккаунта: своя база устройства, полоса «только на этом устройстве» (lib/guest.ts)
  const [guestOn, setGuestOn] = useState(() => guestPref() && !ACTIVE && !store.demoMode());
  const [guestFresh, setGuestFresh] = useState(false); // начал в этом запуске: зала ещё нет, но приложение уже открыто
  const setGuest = useCallback((on: boolean) => { setGuestPref(on); setGuestOn(on); setGuestFresh(on); }, []);
  const guest = guestOn && !auth;
  useEffect(() => { if (auth && guestOn) setGuest(false); }, [auth, guestOn, setGuest]);
  guestWhy.current = guest ? askOf(data.venues.filter((v) => v.on).length, data.bookings.length) : null;
  const [syncAuto, setSyncAutoS] = useState(true);
  useEffect(() => {
    getAuth().then(setAuth, () => {}).finally(() => setAuthKnown(true));
    store.getMeta('syncAuto', true).then(setSyncAutoS);
    store.getMeta(syncKeys.at, 0).then((at) => { if (at) setSync((s) => (s.at ? s : { status: 'ok', at })); });
  }, []);
  const setSyncAuto = useCallback((on: boolean) => { store.setMeta('syncAuto', on); setSyncAutoS(on); }, []);
  // Фоновый обмен (раз в 30 секунд и после каждой правки) обычно длится доли секунды — «Синхронизация…» мигала бы.
  // Показываем её сразу только для первого обмена и по кнопке, а фоновый — если затянулся дольше SYNC_SHOW мс.
  const syncAsked = useRef(false);
  const syncByHand = useCallback(() => { syncAsked.current = true; return syncNow().finally(() => { syncAsked.current = false; }); }, []);
  useEffect(() => {
    let slow = 0;
    const f = () => {
      const st = syncState();
      clearTimeout(slow);
      if (st.status === 'syncing' && !syncAsked.current) {
        setSync((s) => (s.at ? s : st));
        slow = window.setTimeout(() => setSync((s) => (s.status === 'offline' ? s : { ...st, at: st.at || s.at })), SYNC_SHOW);
        return;
      }
      setSync(st);
      if (st.status === 'expired') { setAuth(null); toast(i18n.t('acc_expired')); }
    };
    syncEvents.addEventListener('state', f);
    return () => { clearTimeout(slow); syncEvents.removeEventListener('state', f); };
  }, []);
  // Синхронизация: при изменениях на устройстве, раз в 30 секунд, при возвращении в приложение и появлении сети.
  useEffect(() => {
    if (!auth || !syncAuto) return;
    let tm = 0;
    const soon = () => { clearTimeout(tm); tm = window.setTimeout(() => syncNow(), 800); };
    syncNow();
    store.localChange.addEventListener('change', soon);
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 30_000);
    const vis = () => { if (document.visibilityState === 'visible') syncNow(); };
    document.addEventListener('visibilitychange', vis);
    addEventListener('online', vis);
    return () => {
      clearTimeout(tm); clearInterval(iv);
      store.localChange.removeEventListener('change', soon);
      document.removeEventListener('visibilitychange', vis);
      removeEventListener('online', vis);
    };
  }, [auth, syncAuto]);

  // ---- компании и роли ----
  const [companies, setCompaniesS] = useState<Company[]>(() => prefs.json<Company[]>('companies', []));
  const refreshCompanies = useCallback(async () => {
    try {
      const c = await listCompanies();
      setCompaniesS(c);
      prefs.set('companies', JSON.stringify(c));
      return c;
    } catch { return null; }
  }, []);
  useEffect(() => { if (auth) refreshCompanies(); }, [auth, refreshCompanies]);
  const personal = companies.find((c) => c.personal) || null;
  const company = (ACTIVE ? companies.find((c) => c.id === ACTIVE) : personal) || null;
  // в своей компании (и без входа) — владелец; в чужой — роль с сервера (последняя известная)
  const role: Role = !ACTIVE ? 'owner' : isRole(sync.role) ? sync.role : company?.role || 'viewer';
  const permsKey = (!ACTIVE ? PERMS : sync.perms ?? company?.perms ?? []).filter(isPerm).join(',');
  const perms = useMemo(() => (permsKey ? permsKey.split(',') as Perm[] : []), [permsKey]);
  // ---- подписка ----
  // последняя известная (с сервера при синхронизации, иначе из списка компаний)
  const [billing, setBilling] = useState<Billing | null>(() => company?.billing ?? null);
  useEffect(() => { if (sync.billing) setBilling(sync.billing); }, [sync.billing]);
  useEffect(() => { if (company?.billing) setBilling(company.billing); }, [company?.billing]);
  /** Подписка закончилась: всё видно, но менять нельзя (сервер изменения тоже не примет). Команду и подписку — можно. */
  const readOnly = billing?.status === 'expired';
  const can = useMemo(() => {
    const c = canOf(role, perms);
    return readOnly ? { ...c, create: false, edit: false, cancel: false, delete: false, venues: false, data: false } : c;
  }, [role, perms, readOnly]);
  canRef.current = can;
  denyRef.current = readOnly ? 'sub_readOnly' : 'noRights';
  const [admin, setAdmin] = useState(false);
  useEffect(() => { if (auth) isAdmin().then(setAdmin, () => {}); else setAdmin(false); }, [auth]);
  // вернулись со страницы оплаты: подписка включается уведомлением от Polar — проверяем несколько раз
  useEffect(() => {
    if (!auth || !billingOnStart) return;
    toast(i18n.t('sub_thanks'));
    const ids = [2, 6, 15, 30].map((s) => window.setTimeout(() => { refreshCompanies(); syncNow(); }, s * 1000));
    return () => ids.forEach(clearTimeout);
  }, [auth]); // eslint-disable-line react-hooks/exhaustive-deps
  // ---- сообщения от разработчика ----
  const [anns, setAnns] = useState<Ann[]>(() => prefs.json<Ann[]>('anns', []));
  useEffect(() => {
    if (!auth) { setAnns([]); return; }
    const load = () => loadAnns().then((l) => {
      const local = new Set(prefs.json<string[]>('annsRead', []));
      const v = l.map((a) => (local.has(a.id) ? { ...a, read: true } : a));
      setAnns(v); prefs.set('anns', JSON.stringify(v));
    }, () => {});
    load();
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30 * 60_000);
    return () => clearInterval(iv);
  }, [auth]);
  /** Отметить прочитанными (сразу на устройстве, потом на сервере). */
  const readAnns = useCallback((ids: string[]) => {
    if (!ids.length) return;
    prefs.set('annsRead', JSON.stringify([...new Set([...prefs.json<string[]>('annsRead', []), ...ids])].slice(-200)));
    setAnns((l) => { const v = l.map((a) => (ids.includes(a.id) ? { ...a, read: true } : a)); prefs.set('anns', JSON.stringify(v)); return v; });
    markAnnsRead(ids).catch(() => {});
  }, []);
  // ---- брони с других площадок (iCal) ----
  const cid = auth ? company?.id || null : null;
  const [ical, setIcal] = useState<IcalState | null>(() => (cid ? prefs.json<IcalState | null>('ical.' + cid, null) : null));
  const reloadIcal = useCallback(async () => {
    if (!cid) return null;
    try {
      const st = await loadIcal(cid);
      setIcal(st);
      prefs.set('ical.' + cid, JSON.stringify(st));
      return st;
    } catch { return null; }
  }, [cid]);
  useEffect(() => {
    if (!cid) { setIcal(null); return; }
    setIcal(prefs.json<IcalState | null>('ical.' + cid, null));
    reloadIcal();
    const iv = window.setInterval(() => { if (document.visibilityState === 'visible') reloadIcal(); }, 5 * 60_000);
    const vis = () => { if (document.visibilityState === 'visible') reloadIcal(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, [cid, reloadIcal]);
  const ext = useMemo(() => extBookings(ical), [ical]);
  const openCompany = useCallback((id: string | null) => switchCompany(id, personal?.id), [personal]);
  // ---- валюта компании ----
  const companyCurrency = cleanCurrency(company?.currency) ?? (company ? null : cleanCurrency(prefs.get('currency')));
  useEffect(() => { setCurrencyS(companyCurrency || autoCurrency()); }, [companyCurrency]);
  /** Сменить валюту для всей компании (или на устройстве, если компании нет); null — по региону. */
  const setCurrency = useCallback(async (c: string | null) => {
    if (!company) {
      if (c) prefs.set('currency', c); else prefs.del('currency');
      setCurrencyS(c || autoCurrency());
      return true;
    }
    const prev = companies;
    const next = companies.map((x) => (x.id === company.id ? { ...x, currency: c } : x));
    setCompaniesS(next);
    prefs.set('companies', JSON.stringify(next));
    try { await setCompanyCurrency(company.id, c); return true; } catch {
      setCompaniesS(prev);
      prefs.set('companies', JSON.stringify(prev));
      return false;
    }
  }, [company, companies]);
  // приглашение по ссылке ждёт, пока его примут на странице «Команда»
  const [invite, setInviteS] = useState<string | null>(inviteOnStart);
  const dropInvite = useCallback(() => { clearInvite(); setInviteS(null); }, []);
  // из компании удалили: её копия на устройстве больше не нужна — возвращаемся в свою
  useEffect(() => {
    const f = () => {
      if (!ACTIVE) return;
      toast(i18n.t('tm_lost'));
      setTimeout(() => dropCompany(ACTIVE).finally(() => switchCompany(null)), 2500);
    };
    accessLost.addEventListener('lost', f);
    return () => accessLost.removeEventListener('lost', f);
  }, [i18n]);
  const logout = useCallback(async () => {
    await logout_();
    setAuth(null);
    if (ACTIVE) switchCompany(null); // данные чужой компании остаются на устройстве, но открываем свою
  }, []);
  const deleteCloud = useCallback(async () => {
    await deleteCloud_();
    setAuth(null);
    if (ACTIVE) switchCompany(null);
  }, []);

  // ---- напоминания и бэкап ----
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set(prefs.json<string[]>('dismissed', [])));
  const saveDism = (d: Set<string>) => { prefs.set('dismissed', JSON.stringify([...d].slice(-500))); setDismissed(new Set(d)); };
  const [bkSnooze, setBkSnooze] = useState(() => +(prefs.get('bkSnooze') || 0));
  const [lastBackup, setLastBackup] = useState(() => +(prefs.get('lastBackup') || 0));
  const needBk = Date.now() - lastBackup > 7 * 864e5;
  const bkRem = !auth && !guest && !store.demoMode() && needBk && Date.now() - bkSnooze > 7 * 864e5; // с облаком файл-бэкап не обязателен
  const dismiss = useCallback((keys: string[]) => {
    const d = new Set(dismissed);
    const prevSn = bkSnooze;
    for (const k of keys) { if (k === 'backup') { prefs.set('bkSnooze', String(Date.now())); setBkSnooze(Date.now()); } else d.add(k); }
    saveDism(d);
    return () => {
      const d2 = new Set(d);
      for (const k of keys) d2.delete(k);
      saveDism(d2);
      if (keys.includes('backup')) { prevSn ? prefs.set('bkSnooze', String(prevSn)) : prefs.del('bkSnooze'); setBkSnooze(prevSn); }
    };
  }, [dismissed, bkSnooze]);
  const markBackup = useCallback(() => { const n = Date.now(); prefs.set('lastBackup', String(n)); setLastBackup(n); }, []);

  // ---- push-уведомления ----
  // Настройки, язык и дата бэкапа дублируются в IndexedDB (meta), чтобы их видел service worker.
  const [notify, setNotifyRaw] = useState<NotifySettings>(NOTIFY_DEFAULT);
  useEffect(() => { store.getMeta('notify', NOTIFY_DEFAULT).then((s) => setNotifyRaw({ ...NOTIFY_DEFAULT, ...s })); }, []);
  useEffect(() => { store.setMeta('lang', langPref); }, [langPref]);
  // строки уведомлений для фона (service worker не загружает словари) и валюта сумм в них
  useEffect(() => { store.setMeta('notePack', notePack(lang, currency)); }, [lang, currency]);
  useEffect(() => { store.setMeta('lastBackup', lastBackup); }, [lastBackup]);
  const [pushOn, setPushOn] = useState(false);
  useEffect(() => { getDevice().then((d) => setPushOn(!!d)); }, []);
  const setNotify = useCallback(async (s: NotifySettings): Promise<NotificationPermission | 'unsupported' | 'ok'> => {
    if (s.on && !notify.on) {
      const r = await enableNotifications(s);
      if (r === 'granted') {
        setNotifyRaw(s);
        if (pushSupported()) setPushOn(await enablePush());
      }
      return r;
    }
    await store.setMeta('notify', s);
    setNotifyRaw(s);
    if (!s.on) { unregisterBackground(); await disablePush(); setPushOn(false); }
    return 'ok';
  }, [notify.on]);
  // Push с сервера: держим подписку и отправляем расписание при любых изменениях.
  useEffect(() => {
    if (!ready || !notify.on || !pushSupported() || !notifySupported() || Notification.permission !== 'granted') return;
    const tm = window.setTimeout(async () => {
      const ok = (await getDevice()) ? true : await enablePush();
      setPushOn(ok && (await uploadSchedule()) ? true : !!(await getDevice()));
    }, 1500);
    return () => clearTimeout(tm);
  }, [ready, data, notify, langPref, lastBackup, auth]);
  // Пока приложение открыто: проверка при изменениях данных, по таймеру к ближайшему напоминанию,
  // раз в минуту и при возвращении в приложение.
  useEffect(() => {
    if (!ready || !notify.on || !notifySupported() || Notification.permission !== 'granted') return;
    let tm = 0;
    const run = () => { checkNow().catch(() => {}); };
    const plan = () => {
      clearTimeout(tm);
      const n = nextAt(data, notify, Date.now(), lastBackup);
      if (n != null) tm = window.setTimeout(() => { run(); plan(); }, Math.min(Math.max(n - Date.now() + 500, 1000), 2 ** 31 - 1));
    };
    run(); plan();
    registerBackground();
    const iv = window.setInterval(run, 60_000);
    const vis = () => { if (document.visibilityState === 'visible') { run(); plan(); } };
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(tm); clearInterval(iv); document.removeEventListener('visibilitychange', vis); };
  }, [ready, data, notify, lastBackup]);

  // ---- обучение ----
  const [tourOn, setTourOn] = useState<boolean | 'news'>(false);
  const flashRef = useRef<{ id: string; date: string } | null>(null);

  // ---- действия с данными ----
  // Права проверяются и здесь, и на сервере (он не примет правку, на которую у роли нет прав).
  const actions = useMemo(() => {
    const no = (): Promise<never> => { toastRef.current(denyRef.current); return Promise.reject(new Error('noRights')); };
    return {
      saveBooking: async (b: Booking) => {
        const old = (await store.db.bookings.get(b.id)) || null;
        return bookingNeeds(old as Record<string, unknown> | null, b as unknown as Record<string, unknown>).every((p) => can[p]) ? store.putBooking(b) : no();
      },
      removeBooking: (id: string) => (can.delete ? store.deleteBooking(id) : no()),
      saveWait: (w: Wait) => (can.create ? store.putWait(w) : no()),
      removeWait: (id: string) => (can.create ? store.deleteWait(id) : no()),
      saveVenue: (v: Venue) => (can.venues ? store.putVenue(v) : no()),
      removeVenue: (id: string) => (can.venues ? store.deleteVenue(id) : no()),
      replace: (d: Data) => (can.data ? store.replaceAll(d) : no()),
      loadDemo: () => (can.data ? store.replaceAll(demoData(new Date())) : no()),
      removeDemo: () => (can.data ? store.removeDemo() : no()),
      clearAll: () => (can.data ? store.replaceAll({ venues: [], bookings: [], waits: [] }) : no()),
      mergeData: (d: Data) => (can.data ? store.mergeData(d) : no()),
    };
  }, [can]);

  useEffect(() => { store.persist(); }, []);

  // Возврат со страницы Google: завершаем вход и забираем данные из облака.
  const loginDone = useRef(false);
  useEffect(() => {
    if (!ready || loginDone.current) return;
    loginDone.current = true;
    if (loginOnStart.error) { go('account'); toast(i18n.t('acc_err')); }
    if (!loginOnStart.code) return;
    go(invite ? 'team' : 'cal'); // после входа — сразу к календарю (вход теперь первый экран)
    completeLogin(loginOnStart.code)
      .then(({ undeleted, ...a }) => { setAuth(a); toast(i18n.t(undeleted ? 'acc_undeleted' : 'acc_in')); })
      .catch(() => toast(i18n.t('acc_err')))
      .finally(() => setLoginBusy(false));
  }, [ready]);

  return {
    now, today, R, data, ready, i18n, lang, langPref, setLang, currency, companyCurrency, setCurrency,
    view, go, cur, setCur, dir, wk, setWk, mode, setMode, selD, setSelD, sel, setSel, toggleSel,
    sheet, openSheet, closeSheet, sheetBack, toastS, toast, setToast,
    dismissed, dismiss, needBk, bkRem, lastBackup, markBackup, notify, setNotify, pushOn,
    auth, authKnown, setAuth, guest, guestFresh, setGuest, guestAsk, sync, syncAuto, setSyncAuto, loginBusy, setLoginBusy, completeLogin, logout, deleteCloud, syncNow: syncByHand,
    ical, ext, reloadIcal, anns, readAnns,
    companies, refreshCompanies, company, activeCompany: ACTIVE, personal, role, perms, can, openCompany, invite, dropInvite,
    billing, readOnly, admin, deny: () => toast(i18n.t(denyRef.current)),
    tourOn, setTourOn, flashRef, ...actions,
  };
}

export type App = ReturnType<typeof useApp_>;
const Ctx = createContext<App | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const app = useApp_();
  return (
    <Ctx.Provider value={app}>
      <I18nCtx.Provider value={app.i18n}>{children}</I18nCtx.Provider>
    </Ctx.Provider>
  );
}

export const useApp = () => {
  const a = useContext(Ctx);
  if (!a) throw new Error('useApp вне AppProvider');
  return a;
};
