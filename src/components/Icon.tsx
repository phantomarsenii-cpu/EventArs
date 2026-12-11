import { P, type IconName } from './iconPaths';

/** Иконка из набора прототипа. Пути статичные, поэтому вставляются как разметка; имя не из набора — пустая иконка. */
export function Icon({ n, className }: { n: IconName; className?: string }) {
  return (
    <svg className={'i' + (className ? ' ' + className : '')} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: Object.prototype.hasOwnProperty.call(P, n) ? P[n] : '' }} />
  );
}

export function Chev() {
  return (
    <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}
export type { IconName };
