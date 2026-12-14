const DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

/** ارقام لاتین را به فارسی تبدیل می‌کند. */
export const fa = n => String(n ?? '').replace(/\d/g, d => DIGITS[Number(d)]);

/** متن را برای parse_mode=HTML امن می‌کند. */
export const esc = s => String(s ?? '').replace(/[&<>]/g, c => (
  c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'
));

/** نوار پیشرفت متنی. */
export function bar(pct, width = 10) {
  const n = Math.max(0, Math.min(100, Math.round(pct)));
  const full = Math.round(n / 100 * width);
  return '█'.repeat(full) + '░'.repeat(Math.max(0, width - full));
}
