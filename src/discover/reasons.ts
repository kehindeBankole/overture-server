import type { DatingMode } from '../dating-settings/dating-settings.entity.js';
import {
  INTERESTS,
  LANGUAGES,
  type FamilyPlans,
  type Interest,
  type Language,
  type RelationshipGoal,
} from '../users/profile-options.js';

export interface ReasonFacts {
  relationshipGoal: RelationshipGoal | null;
  interests: Interest[];
  languages: Language[];
  hometown: string | null;
  familyPlans: FamilyPlans | null;
}

const MAX_REASONS = 3;

const GOAL_PHRASES: Record<RelationshipGoal, string> = {
  long_term: 'something long-term',
  long_term_open: 'something long-term',
  short_term: 'something short-term for now',
  figuring_out: 'to see where things go',
};

/**
 * Short sentences explaining why a person is shown, built only from facts both people
 * put on their profiles, ordered by how much they matter for a match. Nothing is
 * inferred and no scores are shown. Religion is left out on purpose: suggesting people
 * by faith is a product decision, not something a rule should do. Manual mode gets no
 * reasons.
 */
export function reasonsFor(
  viewer: ReasonFacts,
  them: ReasonFacts,
  viewerMode: DatingMode | null,
): string[] {
  if (viewerMode !== 'discovery' && viewerMode !== 'agent') return [];
  const reasons: string[] = [];

  if (
    viewer.relationshipGoal &&
    them.relationshipGoal &&
    GOAL_PHRASES[viewer.relationshipGoal] ===
      GOAL_PHRASES[them.relationshipGoal]
  ) {
    reasons.push(`You both want ${GOAL_PHRASES[them.relationshipGoal]}`);
  }

  if (viewer.familyPlans && viewer.familyPlans === them.familyPlans) {
    if (them.familyPlans === 'want') reasons.push('You both want children');
    if (them.familyPlans === 'dont_want') {
      reasons.push('Neither of you wants children');
    }
  }

  const sharedInterests = them.interests.filter((i) =>
    viewer.interests.includes(i),
  );
  if (sharedInterests.length) {
    const names = sharedInterests
      .slice(0, 2)
      .map((i) => INTERESTS.labels[i].toLowerCase());
    reasons.push(`You both like ${names.join(' and ')}`);
  }

  // Almost everyone speaks English, so it isn't a meaningful match.
  const sharedLanguages = them.languages.filter(
    (l) => l !== 'english' && viewer.languages.includes(l),
  );
  if (sharedLanguages.length) {
    reasons.push(`You both speak ${LANGUAGES.labels[sharedLanguages[0]]}`);
  }

  if (
    viewer.hometown &&
    them.hometown &&
    viewer.hometown.trim().toLowerCase() === them.hometown.trim().toLowerCase()
  ) {
    reasons.push(`You're both from ${them.hometown.trim()}`);
  }

  return reasons.slice(0, MAX_REASONS);
}
