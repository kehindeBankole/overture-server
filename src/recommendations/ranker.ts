import type { ProfileDetails } from '../users/profile-details.js';
import {
  DRINKING,
  FAMILY_PLANS,
  HAS_CHILDREN,
  INTERESTS,
  LANGUAGES,
  PROMPTS,
  RELATIONSHIP_GOALS,
  SMOKING,
} from '../users/profile-options.js';
import { ageOn } from '../users/user.js';

// What the model sees of one person. No name, email, photos or user id, and no
// religion: suggesting people by faith is a product decision, not the model's.
export interface RankingProfile {
  ref: string;
  age: number;
  relationshipGoal?: string;
  familyPlans?: string;
  hasChildren?: string;
  interests?: string[];
  languages?: string[];
  hometown?: string;
  area?: string;
  job?: string;
  education?: string;
  drinking?: string;
  smoking?: string;
  heightCm?: number;
  bio?: string;
  prompts?: { question: string; answer: string }[];
}

export interface RankingRequest {
  viewer: RankingProfile & { lookingFor?: string };
  candidates: RankingProfile[];
}

export interface RankedCandidate {
  ref: string;
  reasons: string[];
}

export interface Ranker {
  readonly enabled: boolean;
  readonly model: string | null;
  rank(request: RankingRequest): Promise<RankedCandidate[]>;
}

export const RANKER = Symbol('RANKER');

type Describable = ProfileDetails & {
  dateOfBirth: string;
  bio: string | null;
};

export function describeForRanking(
  ref: string,
  person: Describable,
  today: Date,
): RankingProfile {
  const label = <K extends string>(
    labels: Record<K, string>,
    key: K | null,
  ): string | undefined => (key ? labels[key] : undefined);
  const list = <K extends string>(labels: Record<K, string>, keys: K[]) =>
    keys.length ? keys.map((key) => labels[key]) : undefined;

  const profile: RankingProfile = {
    ref,
    age: ageOn(person.dateOfBirth, today),
    relationshipGoal: label(RELATIONSHIP_GOALS.labels, person.relationshipGoal),
    familyPlans: label(FAMILY_PLANS.labels, person.familyPlans),
    hasChildren: label(HAS_CHILDREN.labels, person.hasChildren),
    interests: list(INTERESTS.labels, person.interests),
    languages: list(LANGUAGES.labels, person.languages),
    hometown: person.hometown ?? undefined,
    area: person.area ?? undefined,
    job: person.jobTitle ?? undefined,
    education: person.education ?? undefined,
    drinking: label(DRINKING.labels, person.drinking),
    smoking: label(SMOKING.labels, person.smoking),
    heightCm: person.heightCm ?? undefined,
    bio: person.bio ?? undefined,
    prompts: person.prompts.length
      ? person.prompts.map((p) => ({
          question: PROMPTS.labels[p.promptId],
          answer: p.answer,
        }))
      : undefined,
  };
  return Object.fromEntries(
    Object.entries(profile).filter(([, value]) => value !== undefined),
  ) as RankingProfile;
}

// The model's answer is checked like user input: unknown or repeated people are
// dropped, and reasons are trimmed and capped.
export function cleanRanking(
  ranked: RankedCandidate[],
  refs: ReadonlySet<string>,
  limits: { maxReasons: number; maxLength: number },
): RankedCandidate[] {
  const seen = new Set<string>();
  const result: RankedCandidate[] = [];
  for (const { ref, reasons } of ranked) {
    if (!refs.has(ref) || seen.has(ref)) continue;
    seen.add(ref);
    result.push({
      ref,
      reasons: reasons
        .map((reason) => reason.trim())
        .filter((reason) => reason && reason.length <= limits.maxLength)
        .slice(0, limits.maxReasons),
    });
  }
  return result;
}
