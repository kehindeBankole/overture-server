import type { SharedTopic } from '../dating-settings/dating-settings.entity.js';
import { describeForRanking } from '../recommendations/ranker.js';
import type { ProfileDetails } from '../users/profile-details.js';
import { RELIGIONS } from '../users/profile-options.js';

export type AgentProfile = Record<string, unknown> & {
  firstName: string;
  age: number;
};

type Person = ProfileDetails & {
  displayName: string;
  dateOfBirth: string;
  bio: string | null;
};

// Fields only told to the other agent when the person turned the topic on.
const TOPIC_FIELDS: Record<SharedTopic, string[]> = {
  job: ['job', 'education'],
  neighbourhood: ['area', 'hometown'],
  family_plans: ['familyPlans', 'hasChildren'],
  faith: ['religion'],
};

// What the person is told their agent shared, in the order the screen lists it.
const SHARED_LABELS: [string[], string][] = [
  [['firstName', 'age'], 'Your first name and age'],
  [['relationshipGoal'], 'Your relationship goal'],
  [['interests', 'languages'], 'Your interests and languages'],
  [['bio', 'prompts'], 'Your bio and prompt answers'],
  [['drinking', 'smoking'], 'Your drinking and smoking habits'],
  [['heightCm'], 'Your height'],
  [['job', 'education'], 'Your job and education'],
  [['area', 'hometown'], 'Your neighbourhood and hometown'],
  [['familyPlans', 'hasChildren'], 'Your family plans'],
  [['religion'], 'Your faith'],
];

export const SHARED_ORDER = SHARED_LABELS.map(([, label]) => label);

// The part of a profile the person's own agent may talk about. Contact details,
// photos and exact location are never in it, whatever the settings say.
export function shareableProfile(
  person: Person,
  topics: readonly SharedTopic[],
  today: Date,
): { profile: AgentProfile; shared: string[] } {
  const described: Record<string, unknown> = {
    ...describeForRanking('', person, today),
  };
  delete described.ref;
  if (person.religion) described.religion = RELIGIONS.labels[person.religion];
  for (const [topic, fields] of Object.entries(TOPIC_FIELDS)) {
    if (topics.includes(topic as SharedTopic)) continue;
    for (const field of fields) delete described[field];
  }
  const profile = {
    firstName: person.displayName,
    ...described,
  } as AgentProfile;
  const shared = SHARED_LABELS.filter(([fields]) =>
    fields.some((field) => profile[field] !== undefined),
  ).map(([, label]) => label);
  return { profile, shared };
}
