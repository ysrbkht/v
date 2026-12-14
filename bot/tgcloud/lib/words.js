/* نرمال‌سازی لغت عربی: تشخیص تکراری و جدا کردن توضیح داخل پرانتز. */

const TASHKEEL = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** اعراب و کشیده را برمی‌دارد. */
export const stripTashkeel = s => String(s ?? '').replace(TASHKEEL, '').replace(/\s+/g, ' ').trim();

/**
 * کلید مقایسه: بدون اعراب، با یکسان‌سازی شکل‌های الف و ی
 * تا «مَدْرَسَة» و «مدرسة» یک لغت شمرده شوند.
 */
export function wordKey(ar) {
  return stripTashkeel(ar)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .toLowerCase();
}

/**
 * «أَثارَ (یُثیرُ، إثارة)» را به لغت و توضیح جدا می‌کند:
 *   { ar: 'أَثارَ', note: 'یُثیرُ، إثارة' }
 */
export function splitArabic(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { ar: '', note: '' };

  // پرانتز آخرین بخش رشته را جدا می‌کنیم، چون توضیح همیشه در پایان است.
  const open = s.lastIndexOf('(');
  if (open > 0 && s.endsWith(')')) {
    const ar = s.slice(0, open).trim();
    const note = s.slice(open + 1, -1).trim();
    if (ar) return { ar, note };
  }
  return { ar: s, note: '' };
}
