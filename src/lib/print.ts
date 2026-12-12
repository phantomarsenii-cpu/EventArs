/** Печать листа #print-doc (PDF — через «Сохранить как PDF»). На время печати заголовок страницы = имя файла. */
export function printAs(title: string) {
  const old = document.title;
  document.title = title;
  const back = () => { document.title = old; window.removeEventListener('afterprint', back); };
  window.addEventListener('afterprint', back);
  window.print();
  setTimeout(back, 60000);
}

/** Имя файла только латиницей: с буквами вроде «ż» или кириллицей часть браузеров сохраняет файл как «download». */
export const asciiName = (title: string, fallback: string) => {
  const base = /[^\u0000-ɏ]/.test(title) ? fallback
    : title.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/ı/g, 'i').replace(/[^A-Za-z0-9 ]/g, '');
  return base.trim().replace(/\s+/g, '-');
};

/** Скачать текст файлом. */
export function download(name: string, body: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.style.display = 'none';
  document.body.append(a); // без этого часть браузеров берёт имя «download»
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
