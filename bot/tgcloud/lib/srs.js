/* موتور تکرار فاصله‌دار (Spaced Repetition).
   همه‌ی زمان‌ها ثانیه‌ی یونیکس هستند. */

export const DAY = 86400;
export const INTERVALS = [1, 2, 4, 8, 16, 32, 60];   // روز، به‌ازای هر مرحله
export const LAST_STAGE = INTERVALS.length - 1;
export const MASTER_STAGE = 5;                       // از این مرحله به بعد «یادگرفته»
export const RELEARN = 10 * 60;                      // پس از پاسخ نادرست: ۱۰ دقیقه

/** مرحله‌ی نمایشی ۱ تا ۷ (برای نشان دادن روی کارت). */
export const levelOf = p => (p && p.reps ? Math.min(INTERVALS.length, (p.stage ?? 0) + 1) : 0);

export const isMastered = p => !!p && p.reps > 0 && (p.stage ?? 0) >= MASTER_STAGE;

/**
 * زمان‌بندی مرور بعدی.
 * knew = true  → یک پله بالا، فاصله بیشتر
 * knew = false → برگشت به مرحله‌ی صفر، ده دقیقه‌ی دیگر
 */
export function schedule(current, knew, now = nowSec()) {
  const base = {
    reps: (current?.reps ?? 0) + 1,
    lapses: current?.lapses ?? 0,
    correct: current?.correct ?? 0,
    introduced: current?.introduced ?? now,
    lastReview: now,
  };

  if (knew) {
    const stage = current && current.reps
      ? Math.min((current.stage ?? 0) + 1, LAST_STAGE)
      : 0;
    return {
      ...base,
      stage,
      due: now + INTERVALS[stage] * DAY,
      correct: base.correct + 1,
    };
  }

  return {
    ...base,
    stage: 0,
    due: now + RELEARN,
    lapses: base.lapses + 1,
  };
}

export function nowSec() {
  return Math.floor(Date.now() / 1000);
}

/** کلید روز به وقت محلی کاربر، برای شمردن فعالیت روزانه. */
export function dayKey(offsetMinutes, at = nowSec()) {
  const d = new Date((at + offsetMinutes * 60) * 1000);
  return d.toISOString().slice(0, 10);
}
