// Single source for validation and GET /profile-options. Only keys are stored, so
// labels can change freely. Adding a key is safe; removing or renaming one needs a
// data migration first.
const options = <const T extends Record<string, string>>(labels: T) => ({
  keys: Object.keys(labels) as [keyof T & string, ...(keyof T & string)[]],
  labels,
});

export const RELATIONSHIP_GOALS = options({
  long_term: 'Long-term relationship',
  long_term_open: 'Long-term, open to short',
  short_term: 'Short-term, open to long',
  figuring_out: 'Still figuring it out',
});

export const RELIGIONS = options({
  christian: 'Christian',
  muslim: 'Muslim',
  traditional: 'Traditional',
  spiritual: 'Spiritual',
  agnostic: 'Agnostic',
  atheist: 'Atheist',
  other: 'Other',
});

const FREQUENCY = { never: 'Never', sometimes: 'Sometimes', often: 'Often' };
export const DRINKING = options(FREQUENCY);
export const SMOKING = options(FREQUENCY);

export const HAS_CHILDREN = options({
  no: "Don't have children",
  yes: 'Have children',
});

export const FAMILY_PLANS = options({
  want: 'Want children',
  dont_want: "Don't want children",
  open: 'Open to children',
  not_sure: 'Not sure yet',
});

export const LANGUAGES = options({
  english: 'English',
  pidgin: 'Pidgin',
  yoruba: 'Yoruba',
  igbo: 'Igbo',
  hausa: 'Hausa',
  edo: 'Edo',
  efik: 'Efik',
  ijaw: 'Ijaw',
  tiv: 'Tiv',
  fulfulde: 'Fulfulde',
  french: 'French',
  arabic: 'Arabic',
  spanish: 'Spanish',
  portuguese: 'Portuguese',
});

export const INTERESTS = options({
  afrobeats: 'Afrobeats',
  amapiano: 'Amapiano',
  live_music: 'Live music',
  nollywood: 'Nollywood',
  movies: 'Movies',
  reading: 'Reading',
  writing: 'Writing',
  art: 'Art',
  photography: 'Photography',
  fashion: 'Fashion',
  cooking: 'Cooking',
  food_spots: 'Trying new food spots',
  travel: 'Travel',
  road_trips: 'Road trips',
  beach_days: 'Beach days',
  football: 'Football',
  basketball: 'Basketball',
  gym: 'Gym',
  running: 'Running',
  dancing: 'Dancing',
  gaming: 'Gaming',
  tech: 'Tech',
  startups: 'Startups',
  faith: 'Faith',
  volunteering: 'Volunteering',
  podcasts: 'Podcasts',
  board_games: 'Board games',
  karaoke: 'Karaoke',
  hiking: 'Hiking',
  pets: 'Pets',
});

export const PROMPTS = options({
  perfect_sunday: 'A perfect Sunday in my city looks like…',
  green_flag: 'A green flag I look for…',
  best_jollof: 'Settle this: the best jollof is…',
  typical_weekend: 'My typical weekend…',
  never_shut_up: "I won't shut up about…",
  first_date: 'The ideal first date…',
  together_we: "We'll get along if…",
  unpopular_opinion: 'My most unpopular opinion…',
  learning: "Something I'm learning right now…",
  love_language: 'My love language is…',
});

export const DETAIL_LIMITS = {
  heightMinCm: 120,
  heightMaxCm: 230,
  textMax: 60, // job, education, hometown, area
  languagesMax: 5,
  interestsMax: 10,
  promptsMax: 3,
  promptAnswerMax: 200,
} as const;

export type RelationshipGoal = (typeof RELATIONSHIP_GOALS.keys)[number];
export type Religion = (typeof RELIGIONS.keys)[number];
export type Frequency = (typeof DRINKING.keys)[number];
export type HasChildren = (typeof HAS_CHILDREN.keys)[number];
export type FamilyPlans = (typeof FAMILY_PLANS.keys)[number];
export type Language = (typeof LANGUAGES.keys)[number];
export type Interest = (typeof INTERESTS.keys)[number];
export type PromptId = (typeof PROMPTS.keys)[number];

export interface PromptAnswer {
  promptId: PromptId;
  answer: string;
}

export function profileOptions() {
  const list = (o: { labels: Record<string, string> }) =>
    Object.entries(o.labels).map(([key, label]) => ({ key, label }));
  return {
    relationshipGoals: list(RELATIONSHIP_GOALS),
    religions: list(RELIGIONS),
    drinking: list(DRINKING),
    smoking: list(SMOKING),
    hasChildren: list(HAS_CHILDREN),
    familyPlans: list(FAMILY_PLANS),
    languages: list(LANGUAGES),
    interests: list(INTERESTS),
    prompts: list(PROMPTS),
    limits: DETAIL_LIMITS,
  };
}
