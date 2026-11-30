import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { DETAIL_FIELDS, pickDetails } from './profile-details.js';
import type { FullProfile, User } from './user.js';
import { UserEntity } from './user.entity.js';

// Profile reads select only these, never email or password_hash.
const PROFILE_COLUMNS = [
  'id',
  'profileStatus',
  'displayName',
  'dateOfBirth',
  'gender',
  'showGenderOnProfile',
  'interestedIn',
  'bio',
  'country',
  ...DETAIL_FIELDS,
] as const satisfies readonly (keyof UserEntity)[];

export type ProfileChanges = Partial<Omit<FullProfile, 'userId'>>;

// The only code that touches the `users` table. Account methods are used by auth;
// profile methods select profile columns only and never return email or password hash.
@Injectable()
export class UsersRepository {
  constructor(
    @InjectRepository(UserEntity) private readonly rows: Repository<UserEntity>,
  ) {}

  async findById(id: string): Promise<User | null> {
    const row = await this.rows.findOneBy({ id });
    return row ? toUser(row) : null;
  }

  async findCredentials(
    email: string,
  ): Promise<{ user: User; passwordHash: string | null } | null> {
    const row = await this.rows.findOneBy({ email });
    return row ? { user: toUser(row), passwordHash: row.passwordHash } : null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.rows.update({ id }, { passwordHash });
  }

  async findPasswordHash(id: string): Promise<string | null> {
    const row = await this.rows.findOne({
      select: { id: true, passwordHash: true },
      where: { id },
    });
    return row?.passwordHash ?? null;
  }

  // ON DELETE CASCADE removes dependent rows. Files in storage are the caller's job.
  async deleteById(id: string): Promise<void> {
    await this.rows.delete({ id });
  }

  async findProfile(id: string): Promise<FullProfile | null> {
    const row = await this.rows.findOne({
      select: Object.fromEntries(
        PROFILE_COLUMNS.map((column) => [column, true]),
      ),
      where: { id },
    });
    return row ? toProfile(row) : null;
  }

  async updateProfile(
    id: string,
    changes: ProfileChanges,
  ): Promise<FullProfile | null> {
    const { status, ...fields } = changes;
    // update() rather than load-and-save(): save() would re-insert a row deleted in
    // between and bring the account back.
    const result = await this.rows.update(
      { id },
      { ...fields, ...(status ? { profileStatus: status } : {}) },
    );
    if (!result.affected) return null;
    return this.findProfile(id);
  }
}

export function toUser(row: UserEntity): User {
  return {
    id: row.id,
    email: row.email,
    rulesAcceptedAt: row.rulesAcceptedAt,
    rulesVersion: row.rulesVersion,
  };
}

function toProfile(
  row: Pick<UserEntity, (typeof PROFILE_COLUMNS)[number]>,
): FullProfile {
  return {
    ...pickDetails(row),
    userId: row.id,
    status: row.profileStatus,
    displayName: row.displayName,
    dateOfBirth: row.dateOfBirth,
    gender: row.gender,
    showGenderOnProfile: row.showGenderOnProfile,
    interestedIn: row.interestedIn,
    bio: row.bio,
    country: row.country,
  };
}
