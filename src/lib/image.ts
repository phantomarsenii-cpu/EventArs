/** Уменьшает фото до max пикселей по длинной стороне и сжимает в JPEG (data URL). */
export function shrink(file: File | undefined | null, max: number): Promise<string | null> {
  return new Promise((res) => {
    if (!file || !/^image\//.test(file.type)) return res(null);
    const r = new FileReader();
    r.onerror = () => res(null);
    r.onload = () => {
      const img = new Image();
      img.onerror = () => res(null);
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.72));
      };
      img.src = r.result as string;
    };
    r.readAsDataURL(file);
  });
}
