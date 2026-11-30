import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type {
  FamilyPlans,
  Frequency,
  HasChildren,
  Interest,
  Language,
  PromptAnswer,
  RelationshipGoal,
  Religion,
} from './profile-options.js';
import type { Gender, ProfileStatus } from './user.js';

// One row holds both the account and the dating profile. Account columns must never
// reach another user, so profile reads select profile columns only.
@Entity({ name: 'users' })
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // Stored trimmed and lowercased so the unique index is case-insensitive.
  @Column({ type: 'varchar', length: 254, unique: true })
  email: string;

  // Nullable to allow accounts that sign in only with Apple or Google.
  @Column({ name: 'password_hash', type: 'varchar', nullable: true })
  passwordHash: string | null;

  @Column({ name: 'rules_accepted_at', type: 'timestamptz', nullable: true })
  rulesAcceptedAt: Date | null;

  @Column({
    name: 'rules_version',
    type: 'varchar',
    length: 32,
    nullable: true,
  })
  rulesVersion: string | null;

  // varchar rather than a Postgres ENUM, which needs a special migration to extend.
  @Column({
    name: 'profile_status',
    type: 'varchar',
    length: 16,
    default: 'draft',
  })
  profileStatus: ProfileStatus;

  @Column({ name: 'display_name', type: 'varchar', length: 50, nullable: true })
  displayName: string | null;

  // `date` has no time zone; the pg driver returns it as 'YYYY-MM-DD'.
  @Column({ name: 'date_of_birth', type: 'date', nullable: true })
  dateOfBirth: string | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  gender: Gender | null;

  @Column({ name: 'show_gender_on_profile', type: 'boolean', default: true })
  showGenderOnProfile: boolean;

  @Column({
    name: 'interested_in',
    type: 'varchar',
    length: 16,
    array: true,
    default: '{}',
  })
  interestedIn: Gender[];

  @Column({ type: 'varchar', length: 500, nullable: true })
  bio: string | null;

  // ISO 3166-1 alpha-2. Nullable for accounts created before it was required.
  @Column({ type: 'char', length: 2, nullable: true })
  country: string | null;

  // Optional details. Null or empty means not answered. Enum-like columns are varchar,
  // validated against profile-options.ts.

  @Column({
    name: 'relationship_goal',
    type: 'varchar',
    length: 16,
    nullable: true,
  })
  relationshipGoal: RelationshipGoal | null;

  @Column({ name: 'height_cm', type: 'smallint', nullable: true })
  heightCm: number | null;

  @Column({ name: 'job_title', type: 'varchar', length: 60, nullable: true })
  jobTitle: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  education: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  hometown: string | null;

  // Free text such as "Yaba, Lagos". Never a GPS position.
  @Column({ type: 'varchar', length: 60, nullable: true })
  area: string | null;

  @Column({ type: 'varchar', length: 16, array: true, default: '{}' })
  languages: Language[];

  @Column({ type: 'varchar', length: 16, nullable: true })
  religion: Religion | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  drinking: Frequency | null;

  @Column({ type: 'varchar', length: 16, nullable: true })
  smoking: Frequency | null;

  @Column({ name: 'has_children', type: 'varchar', length: 16, nullable: true })
  hasChildren: HasChildren | null;

  @Column({ name: 'family_plans', type: 'varchar', length: 16, nullable: true })
  familyPlans: FamilyPlans | null;

  @Column({ type: 'varchar', length: 32, array: true, default: '{}' })
  interests: Interest[];

  // jsonb because it is always read and written whole.
  @Column({ type: 'jsonb', default: () => "'[]'" })
  prompts: PromptAnswer[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
