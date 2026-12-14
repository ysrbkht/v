import { api, db } from 'sdk';
import { eq } from 'sdk/db';
import { progress } from '../schema.js';
import { getOrCreateUser } from '../lib/users.js';
import { startSession, endSession } from '../lib/session.js';
import { fa } from '../lib/fa.js';
import { nowSec, isMastered } from '../lib/srs.js';

const WELCOME =
  '📚 <b>ربات فلش‌کارت لغات</b>\n\n' +
  'لغات عربی کتاب «صدی الحیاة» با معنی فارسی، با تکرار فاصله‌دار.\n' +
  'هر روز چند لغت تازه و مرور لغات قبلی؛ آن‌قدر که در حافظه بماند.\n\n' +
  'برای شروع دکمه را بزنید.';

const startKeyboard = {
  inline_keyboard: [[{ text: '▶️ شروع مرور', callback_data: 's' }]],
};

const HELP =
  '📖 <b>راهنما</b>\n\n' +
  '/start — شروع و آمار کلی\n' +
  '/review — شروع جلسه‌ی مرور\n' +
  '/stop — بستن جلسه‌ی فعلی\n' +
  '/stats — گزارش پیشرفت\n' +
  '/help — همین راهنما\n\n' +
  'هر لغت مرحله دارد؛ هر بار که درست جواب بدهید فاصله‌ی مرور بعدی بیشتر می‌شود ' +
  '(۱، ۲، ۴، ۸، ۱۶، ۳۲ و ۶۰ روز). اگر ندانید، ده دقیقه بعد دوباره می‌آید.';

export default async function (message) {
  const chatId = message.chat.id;
  const text = (message.text ?? '').trim();
  const from = message.from;

  // پیام‌های غیرمتنی را نادیده بگیریم.
  if (!from || !text) return;

  const user = await getOrCreateUser(from);
  const cmd = text.split(/[\s@]/)[0].toLowerCase();

  if (cmd === '/start') {
    // اگر جلسه‌ی نیمه‌کاره‌ای مانده، ببندیم تا شمارنده‌ها قاطی نشوند.
    if (user.session) await endSession({ chatId, messageId: user.session.messageId, session: user.session, user });

    const started = await db
      .select()
      .from(progress)
      .where(eq(progress.userId, user.tgId))
      .all();

    await api.sendMessage({
      chat_id: chatId,
      text: WELCOME + `\n\nتا حالا ${fa(started.length)} لغت را شروع کرده‌اید.`,
      parse_mode: 'HTML',
      reply_markup: startKeyboard,
    });
    return;
  }

  if (cmd === '/review' || cmd === '/next') {
    if (user.session) await endSession({ chatId, messageId: user.session.messageId, session: user.session, user });
    await startSession({ chatId, user });
    return;
  }

  if (cmd === '/stop') {
    if (!user.session) {
      await api.sendMessage({ chat_id: chatId, text: 'جلسه‌ی بازی در جریان نیست.' });
      return;
    }
    await endSession({ chatId, messageId: user.session.messageId, session: user.session, user });
    return;
  }

  if (cmd === '/stats') {
    await api.sendMessage({ chat_id: chatId, text: await statsText(user), parse_mode: 'HTML' });
    return;
  }

  if (cmd === '/help') {
    await api.sendMessage({ chat_id: chatId, text: HELP, parse_mode: 'HTML' });
    return;
  }

  // متن آزاد: راهنمای کوتاه
  await api.sendMessage({
    chat_id: chatId,
    text: 'برای شروع /review بزنید یا /help را ببینید.',
    reply_markup: startKeyboard,
  });
}

/** گزارش کوتاه پیشرفت. */
async function statsText(user) {
  const rows = await db
    .select()
    .from(progress)
    .where(eq(progress.userId, user.tgId))
    .all();

  const total = rows.length;
  const mastered = rows.filter(isMastered).length;
  const learning = rows.filter(p => p.reps > 0 && !isMastered(p)).length;
  const due = rows.filter(p => p.reps > 0 && p.due <= nowSec()).length;
  const pct = total ? Math.round(mastered / total * 100) : 0;

  const full = Math.round(pct / 10);
  const line = '█'.repeat(full) + '░'.repeat(10 - full);

  return (
    '📊 <b>پیشرفت من</b>\n\n' +
    `یادگرفته: <b>${fa(mastered)}</b> از ${fa(total)}\n` +
    `<code>${line}</code> ${fa(pct)}٪\n\n` +
    `در حال یادگیری: ${fa(learning)}\n` +
    `برای مرور الان: ${fa(due)}`
  );
}
