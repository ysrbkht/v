import { table, integer, text, index, uniqueIndex, sql } from 'sdk/db';

/* ------------------------------------------------------------------
   جدول لغات
   owner_id = 0  یعنی لغت عمومی (کتاب صدی الحیاة یا لغات مشترک)
   owner_id = شناسه‌ی تلگرام  یعنی لغت شخصی همان کاربر
------------------------------------------------------------------- */
export const words = table('words', {
  id:        integer('id').primaryKey({ autoIncrement: true }),
  key:       text('key').notNull(),              // شکل نرمال‌شده برای تشخیص تکرار
  ar:        text('ar').notNull(),               // لغت عربی با اعراب
  arPlain:   text('ar_plain').notNull(),         // بدون اعراب، برای جستجو
  note:      text('note'),                       // توضیح داخل پرانتز: ج. مدرسة، یُشیرُ...
  fa:        text('fa').notNull(),               // معنی فارسی
  syn:       text('syn'),                        // مرادف عربی
  lesson:    text('lesson').notNull().default(''), // موضوع؛ خالی یعنی دسته‌بندی نشده
  source:    text('source').notNull().default('sada'),
  ownerId:   integer('owner_id').notNull().default(0),
  audioFileId: text('audio_file_id'),
  imageFileId: text('image_file_id'),
  createdAt: integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
}, (t) => ({
  key:    uniqueIndex('uidx_words_owner_key').on(t.ownerId, t.key),
  lesson: index('idx_words_lesson').on(t.lesson),
  owner:  index('idx_words_owner').on(t.ownerId),
}));

/* ------------------------------------------------------------------
   پیشرفت هر کاربر برای هر لغت
   due و lastReview و introduced به ثانیه‌ی یونیکس هستند.
------------------------------------------------------------------- */
export const progress = table('progress', {
  id:         integer('id').primaryKey({ autoIncrement: true }),
  userId:     integer('user_id').notNull(),      // شناسه‌ی تلگرام
  wordId:     integer('word_id').notNull(),
  stage:      integer('stage').notNull().default(0),
  due:        integer('due').notNull().default(0),
  reps:       integer('reps').notNull().default(0),
  lapses:     integer('lapses').notNull().default(0),
  correct:    integer('correct').notNull().default(0),
  introduced: integer('introduced'),
  lastReview: integer('last_review'),
}, (t) => ({
  pair: uniqueIndex('uidx_progress_user_word').on(t.userId, t.wordId),
  due:  index('idx_progress_user_due').on(t.userId, t.due),
}));

/* ------------------------------------------------------------------
   کاربران ربات و وضعیت جلسه‌ی جاری‌شان
------------------------------------------------------------------- */
export const users = table('users', {
  id:         integer('id').primaryKey({ autoIncrement: true }),
  tgId:       integer('tg_id').notNull().unique(),
  firstName:  text('first_name'),
  lesson:     text('lesson').notNull().default(''),   // '' یعنی همه‌ی درس‌ها
  dailyNew:   integer('daily_new').notNull().default(10),
  tzOffset:   integer('tz_offset').notNull().default(210), // دقیقه؛ ایران +۳:۳۰
  session:    text('session', { mode: 'json' }),
  createdAt:  integer('created_at', { mode: 'timestamp' }).default(sql`(unixepoch())`),
  lastActive: integer('last_active'),
}, (t) => ({
  lesson: index('idx_users_lesson').on(t.lesson),
}));
