/* ------------------------------------------------------------------
   موتور تکرار فاصله‌دار (سبک لایتنر/Anki)
   هر لغت یک «مرحله» دارد؛ با هر پاسخ درست یک پله بالا می‌رود و فاصله
   مرور بعدی بیشتر می‌شود. پاسخ نادرست لغت را به ابتدای صف برمی‌گرداند.
------------------------------------------------------------------- */

export const DAY = 86400000;
export const INTERVALS = [1, 2, 4, 8, 16, 32, 64, 120]; // روز، بر اساس مرحله
export const LAST_STAGE = INTERVALS.length - 1;
export const MASTER_STAGE = 5;   // از این مرحله به بعد «یادگرفته» حساب می‌شود
export const RELEARN_MS = 10 * 60000; // پس از پاسخ نادرست: ۱۰ دقیقه بعد
export const NEW_PER_SESSION = 20;

export const isNew = w => w.stage === undefined || w.stage === null;
export const isMastered = w => !isNew(w) && w.stage >= MASTER_STAGE;
export const dueOf = w => (isNew(w) ? 0 : Number(w.due) || 0);
export const isDue = (w, now = Date.now()) => !isNew(w) && dueOf(w) <= now;
export const levelOf = w => (isNew(w) ? 0 : Math.min(INTERVALS.length, (w.stage | 0) + 1));

export function schedule(w, knew, now = Date.now()) {
  const base = {
    introduced: w.introduced || now,
    lastReview: now,
    reps: (w.reps || 0) + 1,
    lapses: w.lapses || 0,
    correct: w.correct || 0
  };
  if (knew) {
    const stage = isNew(w) ? 0 : Math.min((w.stage | 0) + 1, LAST_STAGE);
    return { ...base, stage, due: now + INTERVALS[stage] * DAY, correct: base.correct + 1 };
  }
  return { ...base, stage: 0, due: now + RELEARN_MS, lapses: base.lapses + 1 };
}

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/* زمان ساخت لغت، چه Timestamp باشد چه عدد */
export const createdAtOf = w => {
  const c = w.createdAt;
  if (!c) return 0;
  if (typeof c === 'number') return c;
  if (typeof c.toMillis === 'function') return c.toMillis();
  if (typeof c.toDate === 'function') return c.toDate().getTime();
  return 0;
};

const sameDay = (a, b) => {
  const x = new Date(a), y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
};

export const addedToday = (w, now = Date.now()) => !!createdAtOf(w) && sameDay(createdAtOf(w), now);
export const reviewedToday = (w, now = Date.now()) => !!w.lastReview && sameDay(Number(w.lastReview), now);

/* روزهای پیاپی ثبت لغت (تا امروز یا دیروز) */
export function streak(words) {
  const days = new Set(words.map(createdAtOf).filter(Boolean).map(t => dayKey(new Date(t))));
  if (!days.size) return 0;
  let n = 0;
  const d = new Date(); d.setHours(12, 0, 0, 0);
  if (!days.has(dayKey(d))) d.setTime(d.getTime() - DAY); // امروز چیزی ثبت نشده: از دیروز بشمار
  while (days.has(dayKey(d))) { n++; d.setTime(d.getTime() - DAY); }
  return n;
}

/* آرایه ۱۴ روزه از تعداد لغات ثبت‌شده در هر روز */
export function dailyCounts(words, days = 14, now = Date.now()) {
  const out = [];
  const d = new Date(now); d.setHours(12, 0, 0, 0);
  for (let i = days - 1; i >= 0; i--) {
    const t = new Date(d.getTime() - i * DAY);
    const k = dayKey(t);
    out.push({
      key: k,
      label: `${t.getDate()}`,
      count: words.filter(w => createdAtOf(w) && dayKey(new Date(createdAtOf(w))) === k).length,
      today: i === 0
    });
  }
  return out;
}

/* صف جلسه مرور: ابتدا مرورهای سررسیده، سپس چند لغت تازه */
export function buildQueue(words, now = Date.now(), limitNew = NEW_PER_SESSION) {
  const due = words.filter(w => isDue(w, now)).sort((a, b) => dueOf(a) - dueOf(b));
  const fresh = words.filter(isNew).sort((a, b) => createdAtOf(b) - createdAtOf(a)).slice(0, limitNew);
  const queue = [...fresh, ...due];
  for (let i = queue.length - 1; i > 0; i--) {           // درهم‌سازی
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  return queue;
}
