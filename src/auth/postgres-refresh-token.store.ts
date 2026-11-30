import { Injectable } from '@nestjs/common';
import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { DataSource } from 'typeorm';

interface Row {
  id: string;
  family_id: string;
  user_id: string;
  created_at: Date;
  expires_at: Date;
  family_expires_at: Date;
  used_at: Date | null;
  claims: Record<string, unknown> | null;
}

// How long a revoked family with no known expiry stays revoked.
const FALLBACK_REVOCATION_DAYS = 90;

// Postgres-backed so sessions survive restarts and can be shared across instances.
// Behaviour follows the RefreshTokenStore contract; see
// test/refresh-token-store.e2e-spec.ts.
@Injectable()
export class PostgresRefreshTokenStore implements RefreshTokenStore {
  constructor(
    private readonly db: DataSource,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const [row] = await this.db.query<Row[]>(
      'SELECT * FROM refresh_tokens WHERE id = $1',
      [id],
    );
    return row ? toRecord(row) : undefined;
  }

  // Also prunes families past their hard expiry, which can no longer be used.
  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.db.query(
      `INSERT INTO refresh_tokens
         (id, family_id, user_id, created_at, expires_at, family_expires_at, used_at, claims)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        record.id,
        record.familyId,
        record.userId,
        record.createdAt,
        record.expiresAt,
        record.familyExpiresAt,
        record.usedAt ?? null,
        record.claims ?? null,
      ],
    );
    await this.db.query(
      'DELETE FROM refresh_tokens WHERE family_expires_at < $1',
      [record.createdAt],
    );
    await this.db.query(
      'DELETE FROM refresh_token_revoked_families WHERE expires_at < $1',
      [record.createdAt],
    );
  }

  // A single conditional UPDATE, so of two racing refreshes exactly one wins. The loser
  // gets false, which the package treats as token reuse.
  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.db.query<[unknown[], number]>(
      'UPDATE refresh_tokens SET used_at = $2 WHERE id = $1 AND used_at IS NULL',
      [id, at],
    );
    return result[1] > 0;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO refresh_token_revoked_families (family_id, revoked_at, expires_at)
       SELECT $1::varchar, now(), COALESCE( -- ::varchar: $1 is used twice, so give it one type
         (SELECT max(family_expires_at) FROM refresh_tokens WHERE family_id = $1::varchar),
         now() + make_interval(days => $2))
       ON CONFLICT (family_id) DO NOTHING`,
      [familyId, FALLBACK_REVOCATION_DAYS],
    );
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const rows = await this.db.query<unknown[]>(
      'SELECT 1 FROM refresh_token_revoked_families WHERE family_id = $1',
      [familyId],
    );
    return rows.length > 0;
  }

  // Revokes only existing families; sessions started afterwards stay valid.
  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO refresh_token_revoked_families (family_id, revoked_at, expires_at)
       SELECT family_id, now(), max(family_expires_at)
         FROM refresh_tokens WHERE user_id = $1
        GROUP BY family_id
       ON CONFLICT (family_id) DO NOTHING`,
      [userId],
    );
  }
}

// The contract expects optional fields to be absent, not null.
function toRecord(row: Row): RefreshTokenRecord {
  return {
    id: row.id,
    familyId: row.family_id,
    userId: row.user_id,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    familyExpiresAt: row.family_expires_at,
    ...(row.used_at ? { usedAt: row.used_at } : {}),
    ...(row.claims ? { claims: row.claims } : {}),
  };
}
