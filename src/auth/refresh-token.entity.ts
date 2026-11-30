import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// Only a SHA-256 of each token is stored. No foreign key to users: the package's
// contract tests use made-up user ids, account deletion already revokes tokens, and
// expired families are pruned on insert.
@Entity({ name: 'refresh_tokens' })
@Index('refresh_tokens_user', ['userId'])
@Index('refresh_tokens_family', ['familyId'])
@Index('refresh_tokens_family_expires', ['familyExpiresAt'])
export class RefreshTokenEntity {
  @PrimaryColumn({ type: 'varchar', length: 128 })
  id: string;

  @Column({ name: 'family_id', type: 'varchar', length: 128 })
  familyId: string;

  @Column({ name: 'user_id', type: 'varchar', length: 128 })
  userId: string;

  @Column({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'family_expires_at', type: 'timestamptz' })
  familyExpiresAt: Date;

  @Column({ name: 'used_at', type: 'timestamptz', nullable: true })
  usedAt: Date | null;

  @Column({ type: 'jsonb', nullable: true })
  claims: Record<string, unknown> | null;
}

// Kept separate from the tokens because a revocation must also cover tokens saved
// after it: a refresh that lost a race can still save one.
@Entity({ name: 'refresh_token_revoked_families' })
@Index('revoked_families_expires', ['expiresAt'])
export class RevokedRefreshFamilyEntity {
  @PrimaryColumn({ name: 'family_id', type: 'varchar', length: 128 })
  familyId: string;

  @Column({ name: 'revoked_at', type: 'timestamptz' })
  revokedAt: Date;

  // After this the family is unusable anyway, so the row can be pruned.
  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;
}
