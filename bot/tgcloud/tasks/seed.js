import { db, fetch } from 'sdk';
import { eq, sql } from 'sdk/db';
import { words } from '../schema.js';
import { parseCSV } from '../lib/csv.js';
import { splitArabic, wordKey, stripTashkeel } from '../lib/words.js';
import { classify } from '../lib/classify.js';

/* ------------------------------------------------------------------
   ریختن لغات کتاب صدی الحیاة در دیتابیس.

   منبع، فایل CSV با سه ستون است: مفردة، مرادف، معنی فارسی.

   این task بی‌خطر است و می‌شود چند بار اجرایش کرد: هر لغت یک کلید یکتا دارد
   و ردیف تکراری ساخته نمی‌شود. پس اگر وسط کار قطع شد، دوباره اجرا کنید.
------------------------------------------------------------------- */

const SOURCES = [
  'https://raw.githubusercontent.com/ysrbkht/temp/main/sada_alhayat_vocab%20(1).csv',
];

const CHUNK = 60;   // تعداد ردیف در هر درج؛ تا سقف متغیر SQLite رد نشود

export default async function () {
  let csv = null;
  let used = null;

  for (const url of SOURCES) {
    try {
      const res = await fetch(url);
      if (!res.ok) { console.warn('دریافت نشد', url, res.status); continue; }
      csv = await res.text();
      used = url;
      break;
    } catch (e) {
      console.warn('خطا در دریافت', url, e?.message);
    }
  }

  if (!csv) throw new Error('هیچ‌کدام از منابع CSV در دسترس نبود.');

  const rows = parseCSV(csv);
  console.log('CSV خوانده شد:', used, '— ردیف‌ها:', rows.length);

  // سرسطر را بردار: مفردة / مرادف / معنی فارسی
  if (rows.length && /مفرد|arabic|لغت/i.test(rows[0][0] ?? '')) rows.shift();

  // آماده‌سازی و حذف تکراری‌های داخل خود فایل
  const seen = new Set();
  const prepared = [];

  for (const row of rows) {
    const rawAr = (row[0] ?? '').trim();
    const syn = (row[1] ?? '').trim();
    const faText = (row[2] ?? '').trim();

    if (!rawAr || !faText) continue;

    const { ar, note } = splitArabic(rawAr);
    if (!ar) continue;

    const key = wordKey(ar);
    if (!key || seen.has(key)) continue;
    seen.add(key);

    prepared.push({
      key,
      ar,
      arPlain: stripTashkeel(ar),
      note: note || null,
      fa: faText,
      syn: syn || null,
      lesson: classify({ ar, note, fa: faText, syn }),
      source: 'sada',
      ownerId: 0,
    });
  }

  console.log('لغت‌های یکتا و آماده:', prepared.length);

  // درج دسته‌ای
  let inserted = 0;
  for (let i = 0; i < prepared.length; i += CHUNK) {
    const slice = prepared.slice(i, i + CHUNK);
    try {
      await db.insert(words).values(slice).onConflictDoNothing().run();
      inserted += slice.length;
    } catch (e) {
      // اگر یک دسته رد شد، بقیه ادامه پیدا کنند
      console.error('خطا در دسته‌ی', i, e?.message);
    }
    if (i % (CHUNK * 10) === 0) console.log('تا اینجا:', i + slice.length);
  }

  const total = await db.select({ n: sql`count(*)` }).from(words).where(eq(words.ownerId, 0)).get();

  // توزیع درس‌ها، برای اینکه بشود دید دسته‌بندی چقدر خوب کار کرده
  const byLesson = await db
    .select({ lesson: words.lesson, n: sql`count(*)` })
    .from(words)
    .where(eq(words.ownerId, 0))
    .groupBy(words.lesson)
    .all();

  console.log('توزیع درس‌ها:');
  for (const row of byLesson.sort((a, b) => b.n - a.n)) {
    console.log(`  ${row.lesson || '—'}: ${row.n}`);
  }

  const result = { inserted, read: prepared.length, total: total?.n ?? 0, lessons: byLesson.length };
  console.log('تمام شد:', JSON.stringify(result));
  return result;
}
