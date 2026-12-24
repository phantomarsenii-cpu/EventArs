import { Fragment, type ReactNode } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { annText, type Ann } from '../lib/announce';

/** Текст с переносами строк; ссылки https:// — кликабельные. */
export function AnnBody({ text }: { text: string }) {
  const out: ReactNode[] = [];
  text.split('\n').forEach((line, i) => {
    if (i) out.push(<br key={'br' + i} />);
    line.split(/(https?:\/\/[^\s<>"]+)/g).forEach((part, j) => {
      if (/^https?:\/\//.test(part)) {
        const href = part.replace(/[.,;:!?)]+$/, ''), tail = part.slice(href.length);
        out.push(<Fragment key={i + '-' + j}><a href={href} target="_blank" rel="noopener noreferrer">{href}</a>{tail}</Fragment>);
      } else if (part) out.push(<Fragment key={i + '-' + j}>{part}</Fragment>);
    });
  });
  return <p className="ann-b">{out}</p>;
}

/** Окно с сообщениями от разработчика. */
export function AnnSheet({ list }: { list: Ann[] }) {
  const app = useApp();
  const { t } = useI18n();
  return (
    <>
      <h2><Icon n="bell" /> {t('an_title')}</h2>
      {list.map((a) => {
        const x = annText(a.texts, app.lang);
        return (
          <div className="ann" key={a.id} data-ann={a.id}>
            <small>{new Date(a.created).toLocaleDateString(app.i18n.loc, { day: 'numeric', month: 'long', year: 'numeric' })}</small>
            {x.t && <b>{x.t}</b>}
            {x.b && <AnnBody text={x.b} />}
          </div>
        );
      })}
      <button className="btn pri" id="ann-ok" style={{ width: '100%', marginTop: 6 }} onClick={() => app.sheetBack()}><Icon n="check" />{t('an_ok')}</button>
    </>
  );
}
