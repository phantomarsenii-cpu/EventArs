/* Шаги «Назад» внутри панели: панель поверх панели, раскрытый раздел, меню, увеличенное фото.
   Каждый шаг — запись в истории браузера ({ st: глубина }); «Назад» (кнопка, жест) закрывает верхний шаг.
   Если шаг закрыли в интерфейсе (нажали ещё раз), его запись убирается тихо — без закрытия соседних. */
const steps: (() => void)[] = [];
let silent = 0;
const depth = () => ((history.state as { st?: number } | null)?.st) || 0;

/** Открыть шаг. close — что сделать по «Назад». Возвращает функцию «закрыли сами». */
export function pushStep(close: () => void): () => void {
  steps.push(close);
  const n = steps.length;
  history.pushState({ ...(history.state || {}), st: n }, '', location.href);
  return () => {
    if (steps.length === n && depth() === n) { steps.pop(); silent++; history.back(); }
  };
}

/** Сколько шагов открыто (без вызова их close) — сбрасывается при закрытии панели целиком. */
export function dropSteps(): number {
  const n = steps.length;
  steps.length = 0;
  return n;
}

export const stepCount = () => steps.length;

if (typeof addEventListener === 'function') addEventListener('popstate', () => {
  if (silent) { silent--; return; }
  const d = depth();
  while (steps.length > d) steps.pop()!();
});
