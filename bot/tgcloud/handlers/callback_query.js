import { api } from 'sdk';
import { getOrCreateUser } from '../lib/users.js';
import { startSession, revealCard, gradeCard, endSession } from '../lib/session.js';

/*
  callback_data:
    s          شروع جلسه
    r:<i>      نمایش معنی کارت i
    y:<i>      می‌دانستم
    n:<i>      نمی‌دانستم
    x          پایان جلسه
*/

export default async function (query) {
  const chatId = query.message?.chat?.id;
  const messageId = query.message?.message_id;
  const data = query.data ?? '';

  await api.answerCallbackQuery({ callback_query_id: query.id });

  if (!chatId) return;

  const user = await getOrCreateUser(query.from);

  if (data === 's') {
    if (user.session) {
      await endSession({ chatId, messageId: user.session.messageId, session: user.session, user });
    }
    await startSession({ chatId, user });
    return;
  }

  if (data === 'x') {
    if (!user.session) return;
    await endSession({ chatId, messageId, session: user.session, user });
    return;
  }

  if (!user.session) {
    await api.sendMessage({
      chat_id: chatId,
      text: 'این دکمه مربوط به جلسه‌ای است که تمام شده. /review بزنید تا جلسه‌ی تازه شروع شود.',
    });
    return;
  }

  const session = user.session;
  const [action, indexRaw] = data.split(':');
  const index = Number(indexRaw);

  // اگر روی دکمه‌ی یک کارت قدیمی زده شده باشد، نادیده بگیریم.
  if (Number.isFinite(index) && index !== session.i) return;

  if (action === 'r') {
    await revealCard({ chatId, messageId, session, user });
    return;
  }

  if (action === 'y' || action === 'n') {
    // اگر کاربر بدون دیدن معنی جواب داد، اول معنی را نشان بده تا یاد بگیرد.
    if (!session.revealed) {
      await revealCard({ chatId, messageId, session, user });
      return;
    }
    await gradeCard({ chatId, messageId, session, user, knew: action === 'y' });
  }
}
