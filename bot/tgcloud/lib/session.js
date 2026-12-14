import { api, db } from 'sdk';
import { eq, and, gt, lte, asc, inArray } from 'sdk/db';
import { words, progress } from '../schema.js';
import { saveUser } from './users.js';
import { fa, esc } from './fa.js';
import { schedule, levelOf, nowSec } from './srs.js';

const SESSION_SIZE = 20;    // حداکثر لغت در یک جلسه
const PAGE = 200;           // اندازه‌ی صفحه هنگام جستجوی لغت تازه

/* ------------------------------------------------------------------
   انتخاب لغات جلسه
------------------------------------------------------------------- */

/** لغات سررسیده‌ی کاربر، قدیمی‌ترین سررسید اول. */
async function dueWords(user, now) {
  const rows = await db
    .select()
    .from(progress)
    .where(and(
      eq(progress.userId, user.tgId),
      gt(progress.reps, 0),
      lte(progress.due, now),
    ))
    .orderBy(asc(progress.due))
    .limit(SESSION_SIZE)
    .all();

  if (!rows.length) return [];
  const ids = rows.map(r => r.wordId);
  const found = await db.select().from(words).where(inArray(words.id, ids)).all();
  const byId = new Map(found.map(w => [w.id, w]));

  // ترتیب سررسید را نگه می‌داریم
  return rows.map(r => byId.get(r.wordId)).filter(Boolean);
}

/** لغاتی که کاربر هنوز ندیده است، به ترتیب شناسه. */
async function freshWords(user, howMany) {
  if (howMany <= 0) return [];

  const seen = await db
    .select({ wordId: progress.wordId })
    .from(progress)
    .where(eq(progress.userId, user.tgId))
    .all();
  const seenIds = new Set(seen.map(r => r.wordId));

  const picked = [];
  let offset = 0;

  // صفحه‌صفحه جلو می‌رویم تا به تعداد لازم لغت دیده‌نشده برسیم.
  while (picked.length < howMany && offset < 8000) {
    const where = user.lesson
      ? and(eq(words.ownerId, 0), eq(words.lesson, user.lesson))
      : eq(words.ownerId, 0);

    const page = await db
      .select()
      .from(words)
      .where(where)
      .orderBy(asc(words.id))
      .limit(PAGE)
      .offset(offset)
      .all();

    if (!page.length) break;

    for (const w of page) {
      if (seenIds.has(w.id)) continue;
      picked.push(w);
      if (picked.length >= howMany) break;
    }
    offset += PAGE;
  }

  return picked;
}

/* ------------------------------------------------------------------
   نمایش کارت
------------------------------------------------------------------- */

const levelDots = w => {
  const p = w.__p;
  return p && p.reps
    ? '●'.repeat(Math.min(5, levelOf(p))) + '○'.repeat(Math.max(0, 5 - levelOf(p)))
    : '○○○○○';
};

function cardHtml(item, revealed) {
  const w = item;
  const lines = [];

  lines.push(`<b>${esc(w.ar)}</b>`);
  if (w.note) lines.push(`<i>${esc(w.note)}</i>`);
  lines.push('');
  lines.push(`<code>${levelDots(w)}</code>`);

  if (revealed) {
    lines.push('');
    lines.push('──────────');
    lines.push(`<b>${esc(w.fa)}</b>`);
    if (w.syn) lines.push(`<i>مرادف: ${esc(w.syn)}</i>`);
  }

  return lines.join('\n');
}

function cardKeyboard(session, revealed) {
  const i = session.i;
  if (revealed) {
    return {
      inline_keyboard: [[
        { text: '❌ نمی‌دانستم', callback_data: `n:${i}` },
        { text: '✅ می‌دانستم', callback_data: `y:${i}` },
      ]],
    };
  }
  return {
    inline_keyboard: [[
      { text: 'نمایش معنی', callback_data: `r:${i}` },
      { text: 'پایان', callback_data: 'x' },
    ]],
  };
}

/** کارت جاری را در همان پیام می‌نویسد. */
export async function paintCard(chatId, messageId, session) {
  const item = session.items[session.i];
  if (!item) return;

  const text = cardHtml(item, session.revealed);

  try {
    await api.editMessageText({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      reply_markup: cardKeyboard(session, session.revealed),
    });
  } catch (e) {
    // «message is not modified» وقتی کاربر دوباره روی همان دکمه بزند؛ خطا نیست.
    if (!/not modified/i.test(e?.description ?? e?.message ?? '')) throw e;
  }
}

/* ------------------------------------------------------------------
   شروع و پایان جلسه
------------------------------------------------------------------- */

export async function startSession({ chatId, user }) {
  const now = nowSec();

  const due = await dueWords(user, now);
  const room = Math.max(0, SESSION_SIZE - due.length);
  const freshQuota = Math.max(0, user.dailyNew ?? 10);
  const fresh = await freshWords(user, Math.min(freshQuota, room));

  // تازه‌ها اول، بعد مرورهای سررسیده‌ی قدیمی‌تر.
  const picked = [...fresh, ...due];
  if (!picked.length) {
    await api.sendMessage({
      chat_id: chatId,
      text: '🔍 لغتی برای مرور نیست.\n\nیا همه‌ی لغات امروز مرور شده‌اند، یا هنوز لغتی ثبت نشده است.',
      parse_mode: 'HTML',
    });
    return;
  }

  // اطلاعات پیشرفت را برای نشان دادن مرحله روی کارت همراه می‌کنیم.
  const ids = picked.map(w => w.id);
  const prog = await db
    .select()
    .from(progress)
    .where(and(eq(progress.userId, user.tgId), inArray(progress.wordId, ids)))
    .all();
  const byWord = new Map(prog.map(p => [p.wordId, p]));

  const items = picked.map(w => ({
    id: w.id,
    ar: w.ar,
    note: w.note ?? '',
    fa: w.fa,
    syn: w.syn ?? '',
    __p: byWord.get(w.id) ?? null,
  }));

  const session = {
    items,
    i: 0,
    right: 0,
    wrong: 0,
    revealed: false,
    startedAt: now,
  };

  await saveUser(user, { session });

  const sent = await api.sendMessage({
    chat_id: chatId,
    text: cardHtml(items[0], false),
    parse_mode: 'HTML',
    reply_markup: cardKeyboard(session, false),
  });

  await saveUser(user, { session: { ...session, messageId: sent.message_id } });
}

export async function endSession({ chatId, messageId, session, user }) {
  const done = session.right + session.wrong;
  const pct = done ? Math.round(session.right / done * 100) : 0;

  const text = done
    ? `🏁 <b>جلسه تمام شد</b>\n\n` +
      `✅ درست: ${fa(session.right)}\n` +
      `❌ نادرست: ${fa(session.wrong)}\n` +
      `📊 ${fa(pct)}٪ پاسخ درست از ${fa(done)} لغت\n\n` +
      `برای جلسه‌ی بعد /review بزنید.`
    : 'جلسه بسته شد.\n\nهر وقت خواستید دوباره /review بزنید.';

  if (messageId) {
    try {
      await api.editMessageText({
        chat_id: chatId,
        message_id: messageId,
        text,
        parse_mode: 'HTML',
      });
    } catch {
      await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML' });
    }
  } else {
    await api.sendMessage({ chat_id: chatId, text, parse_mode: 'HTML' });
  }

  await saveUser(user, { session: null });
}

/* ------------------------------------------------------------------
   پاسخ به دکمه‌ها
------------------------------------------------------------------- */

/** لغت را به پاسخ دادن به دکمه‌ی «نمایش معنی» تبدیل می‌کند. */
export async function revealCard({ chatId, messageId, session, user }) {
  if (session.revealed) return;
  session.revealed = true;
  await saveUser(user, { session });
  await paintCard(chatId, messageId, session);
}

/**
 * ثبت پاسخ و رفتن به کارت بعدی.
 * لغت نادرست یک بار دیگر، در انتهای همین جلسه، برمی‌گردد.
 */
export async function gradeCard({ chatId, messageId, session, user, knew }) {
  const item = session.items[session.i];
  const now = nowSec();

  const current = await db
    .select()
    .from(progress)
    .where(and(eq(progress.userId, user.tgId), eq(progress.wordId, item.id)))
    .get();

  const next = schedule(current, knew, now);

  if (current) {
    await db.update(progress).set(next).where(eq(progress.id, current.id)).run();
  } else {
    await db.insert(progress)
      .values({ userId: user.tgId, wordId: item.id, ...next })
      .onConflictDoNothing()
      .run();
  }

  if (knew) {
    session.right++;
  } else {
    session.wrong++;
    // دوباره در همین جلسه، تا آخر
    if (session.items.length < 60) {
      session.items.push({ ...item, __p: { ...next } });
    }
  }

  item.__p = { ...next };
  session.i++;
  session.revealed = false;

  if (session.i >= session.items.length) {
    return endSession({ chatId, messageId, session, user });
  }

  await saveUser(user, { session });
  await paintCard(chatId, messageId, session);
}
