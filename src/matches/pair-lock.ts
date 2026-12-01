import type { EntityManager } from 'typeorm';

// Serialises everything that can create or end a match between two people (like,
// unlike, block). Held until the transaction commits.
export async function lockPair(
  tx: EntityManager,
  userId: string,
  otherUserId: string,
): Promise<[string, string]> {
  const [userAId, userBId] = [userId, otherUserId].sort();
  await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `match:${userAId}:${userBId}`,
  ]);
  return [userAId, userBId];
}
