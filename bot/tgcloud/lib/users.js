import { db } from 'sdk';
import { eq } from 'sdk/db';
import { users } from '../schema.js';
import { nowSec } from './srs.js';

/** کاربر را می‌آورد یا می‌سازد. */
export async function getOrCreateUser(from) {
  const existing = await db.select().from(users).where(eq(users.tgId, from.id)).get();

  if (existing) {
    await db.update(users).set({ lastActive: nowSec() }).where(eq(users.id, existing.id)).run();
    return existing;
  }

  await db.insert(users)
    .values({ tgId: from.id, firstName: from.first_name ?? '', lastActive: nowSec() })
    .onConflictDoNothing()
    .run();

  return db.select().from(users).where(eq(users.tgId, from.id)).get();
}

/** ذخیره‌ی تغییرات کاربر. */
export async function saveUser(user, patch) {
  await db.update(users).set(patch).where(eq(users.id, user.id)).run();
  return { ...user, ...patch };
}
