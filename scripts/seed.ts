/**
 * Dev seed: 30 profiles to browse, like and match with. Run with `bun run db:seed`.
 *
 * Every profile is created through the real services (register, profile, settings,
 * photo upload), so seeded data passes the same validation, EXIF stripping and
 * storage path as real data.
 *
 * Safe to re-run: it first deletes every account on SEED_DOMAIN and their photo files.
 * It also makes some seed profiles like each local account that has finished setup, so
 * liking them back produces a match. Re-run after creating a new account to give it likes.
 *
 * Photos are AI-generated portraits for local development only.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { getDiskToken, type StorageDisk } from '@nestjs/storage';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { CURRENT_RULES_VERSION } from '../src/auth/auth.schemas.js';
import { AuthService } from '../src/auth/auth.service.js';
import { CURRENT_AGENT_CONSENT_VERSION } from '../src/dating-settings/dating-settings.schemas.js';
import { DatingSettingsService } from '../src/dating-settings/dating-settings.service.js';
import { DiscoverRepository } from '../src/discover/discover.repository.js';
import { PHOTOS_DISK } from '../src/photos/photo-urls.js';
import { PhotosService } from '../src/photos/photos.service.js';
import type { ProfileDetails } from '../src/users/profile-details.js';
import type { Gender } from '../src/users/user.js';
import { UsersService } from '../src/users/users.service.js';

const SEED_DOMAIN = 'seed.overture.dev';
const PASSWORD = 'playtime123';
const PHOTOS = join(import.meta.dirname, 'seed', 'photos');

interface Person {
  name: string;
  born: string;
  gender: Gender;
  interestedIn: Gender[];
  mode: 'discovery' | 'manual' | 'agent';
  photo: string;
  bio: string;
}

const woman = (
  name: string,
  born: string,
  photo: string,
  bio: string,
  interestedIn: Gender[] = ['man'],
): Person => ({
  name,
  born,
  gender: 'woman',
  interestedIn,
  mode: 'discovery',
  photo,
  bio,
});
const man = (
  name: string,
  born: string,
  photo: string,
  bio: string,
  interestedIn: Gender[] = ['woman'],
): Person => ({
  name,
  born,
  gender: 'man',
  interestedIn,
  mode: 'manual',
  photo,
  bio,
});

const PEOPLE: Person[] = [
  woman(
    'Amara',
    '1997-03-12',
    'woman-market-1',
    'Product designer who reads the last page first. Happiest at a slow Sunday market.',
  ),
  woman(
    'Chiamaka',
    '1995-08-02',
    'woman-market-2',
    'Pharmacist by day, amateur baker by night. My puff-puff has fans.',
  ),
  woman(
    'Funke',
    '1999-01-21',
    'woman-market-3',
    'Law student. Will debate you about the best jollof and win.',
  ),
  woman(
    'Ngozi',
    '1993-11-30',
    'woman-market-4',
    'Architect. I notice buildings before I notice people. Working on it.',
  ),
  woman(
    'Adaeze',
    '1996-05-17',
    'woman-cowork-1',
    'Fintech PM. Looking for someone who answers texts like they mean it.',
  ),
  woman(
    'Temi',
    '1994-09-09',
    'woman-cowork-2',
    'Data analyst, gym regular, terrible at keeping plants alive.',
    ['man', 'woman'],
  ),
  woman(
    'Bisola',
    '1998-02-14',
    'woman-cowork-3',
    'Startup lawyer. Weekends are for Afrobeats and long brunches.',
  ),
  woman(
    'Zainab',
    '1992-07-25',
    'woman-cowork-4',
    'Doctor in Abuja. Calm in emergencies, chaotic in the kitchen.',
  ),
  woman(
    'Kemi',
    '2000-04-03',
    'woman-beach-1',
    'Marketing at a music label. I will make you a playlist on date two.',
  ),
  woman(
    'Ifeoma',
    '1997-12-19',
    'woman-beach-2',
    'Nurse. Beach on Saturdays, church on Sundays, Netflix in between.',
  ),
  woman(
    'Halima',
    '1995-06-06',
    'woman-beach-3',
    'Civil engineer who loves road trips. Show me a town I have not seen.',
    ['man', 'woman'],
  ),
  woman(
    'Yewande',
    '2001-10-28',
    'woman-beach-4',
    'Fashion student. Thrifting is a sport and I am competitive.',
  ),
  woman(
    'Nkechi',
    '1991-03-08',
    'woman-cafe-1',
    'Teacher. Kind, curious, and always the first one on the dance floor.',
  ),
  woman(
    'Damilola',
    '1996-01-11',
    'woman-cafe-2',
    'Accountant. Spreadsheets at work, spontaneous everywhere else.',
  ),
  woman(
    'Folake',
    '1993-08-22',
    'woman-cafe-3',
    'Run a small catering business. Feeding people is my love language.',
    ['man', 'woman'],
  ),
  woman(
    'Aisha',
    '1998-05-30',
    'woman-cafe-4',
    'Software engineer. Coffee snob, cat person, open to being converted.',
  ),
  man(
    'Tunde',
    '1994-02-10',
    'man-street-1',
    'Civil servant with a secret talent for grilling suya.',
  ),
  man(
    'Emeka',
    '1992-10-05',
    'man-street-2',
    'Logistics founder. I know every shortcut in Lagos traffic.',
  ),
  man(
    'Seun',
    '1997-07-14',
    'man-street-3',
    'Photographer. Let me take your picture at golden hour.',
    ['man'],
  ),
  man(
    'Chidi',
    '1995-12-01',
    'man-street-4',
    'Bank analyst. Football on Saturdays, cooking for friends on Sundays.',
  ),
  man(
    'Ibrahim',
    '1991-04-18',
    'man-agbada-1',
    'Event planner. I have been to every wedding in Abuja. Every one.',
  ),
  man(
    'Kunle',
    '1993-09-27',
    'man-agbada-2',
    'Lawyer. Old soul, loves highlife and long conversations.',
  ),
  man(
    'Obinna',
    '1996-06-23',
    'man-agbada-3',
    'Engineer at a solar startup. Powering Nigeria one roof at a time.',
  ),
  man(
    'Femi',
    '1998-01-30',
    'man-agbada-4',
    'Music producer. Ask me about the beat I made at 3am.',
    ['man'],
  ),
  man(
    'Musa',
    '1994-11-12',
    'man-cafe-1',
    'Bookworm and history nerd. Currently reading about the Benin Bronzes.',
    ['woman', 'man'],
  ),
  man(
    'Dapo',
    '1990-03-03',
    'man-cafe-2',
    'Chef. Your first meal on me, your opinion on it is mandatory.',
  ),
  man(
    'Uche',
    '1999-08-08',
    'man-cafe-3',
    'Med student. Running on coffee and good intentions.',
  ),
  man(
    'Tobi',
    '1997-05-05',
    'man-cafe-4',
    'UX researcher. I ask too many questions, in a good way.',
    ['woman', 'man'],
  ),
  {
    name: 'Kamsi',
    born: '1999-09-19',
    gender: 'non_binary',
    interestedIn: ['woman', 'man', 'non_binary'],
    mode: 'discovery',
    photo: 'nonbinary-1',
    bio: 'Illustrator. Murals, matcha and long walks around Yaba.',
  },
  {
    name: 'Ayo',
    born: '1996-02-26',
    gender: 'non_binary',
    interestedIn: ['woman', 'man', 'non_binary'],
    mode: 'agent',
    photo: 'nonbinary-3',
    bio: 'Writer and podcaster. Tell me something nobody asks you about.',
  },
];

// Optional details vary by index. Some are left empty on purpose, so profiles with
// missing sections get exercised too.
const pick = <T>(list: readonly T[], i: number): T => list[i % list.length];
const JOBS = [
  'Product designer',
  'Pharmacist',
  'Lawyer',
  'Architect',
  'Product manager',
  'Data analyst',
  'Doctor',
  'Teacher',
  'Accountant',
  'Software engineer',
  'Nurse',
  'Engineer',
];
const SCHOOLS = [
  'University of Lagos',
  'Obafemi Awolowo University',
  'University of Ibadan',
  'University of Nigeria, Nsukka',
  'Covenant University',
  'Ahmadu Bello University',
  null,
];
const HOMETOWNS = [
  'Ibadan',
  'Enugu',
  'Abeokuta',
  'Kano',
  'Benin City',
  'Port Harcourt',
  'Lagos',
  'Jos',
];
const AREAS = [
  'Yaba, Lagos',
  'Lekki, Lagos',
  'Ikeja, Lagos',
  'Surulere, Lagos',
  'Wuse, Abuja',
  'Victoria Island, Lagos',
  'Maitama, Abuja',
  null,
];
const LANGS = [
  ['english', 'yoruba'],
  ['english', 'igbo', 'pidgin'],
  ['english', 'hausa'],
  ['english', 'pidgin'],
  ['english', 'yoruba', 'french'],
  ['english', 'edo'],
] as const;
const INTEREST_SETS = [
  ['afrobeats', 'cooking', 'travel'],
  ['football', 'gym', 'tech'],
  ['reading', 'podcasts', 'art'],
  ['beach_days', 'dancing', 'amapiano'],
  ['nollywood', 'food_spots', 'karaoke'],
  ['startups', 'running', 'photography'],
  ['faith', 'volunteering', 'cooking'],
  ['fashion', 'live_music', 'road_trips'],
] as const;
const PROMPT_SETS = [
  [
    {
      promptId: 'perfect_sunday',
      answer: 'Church, a long lunch, then suya by the water.',
    },
    {
      promptId: 'best_jollof',
      answer: 'Nigerian. With party rice smoke. Next question.',
    },
  ],
  [
    {
      promptId: 'green_flag',
      answer: 'You remember small things I told you weeks ago.',
    },
  ],
  [
    {
      promptId: 'first_date',
      answer: 'A food market, then a walk with no plan.',
    },
    {
      promptId: 'never_shut_up',
      answer: 'Why Lagos traffic should be studied by scientists.',
    },
    {
      promptId: 'love_language',
      answer: 'Quality time, and sharing my small chops.',
    },
  ],
  [
    {
      promptId: 'typical_weekend',
      answer: 'Gym, brunch with friends, a Nollywood movie.',
    },
  ],
  [],
] as const;

function detailsFor(i: number): Partial<ProfileDetails> {
  return {
    relationshipGoal: pick(
      [
        'long_term',
        'long_term_open',
        'figuring_out',
        'long_term',
        'short_term',
      ] as const,
      i,
    ),
    heightCm: 155 + ((i * 7) % 36),
    jobTitle: pick(JOBS, i),
    education: pick(SCHOOLS, i),
    hometown: pick(HOMETOWNS, i),
    area: pick(AREAS, i),
    languages: [...pick(LANGS, i)],
    religion: pick(
      ['christian', 'muslim', 'christian', 'spiritual', null] as const,
      i,
    ),
    drinking: pick(['sometimes', 'never', 'often', null] as const, i),
    smoking: pick(['never', 'never', 'sometimes'] as const, i),
    hasChildren: pick(['no', 'no', 'no', 'yes'] as const, i),
    familyPlans: pick(
      ['want', 'open', 'not_sure', 'want', 'dont_want'] as const,
      i,
    ),
    interests: [...pick(INTEREST_SETS, i)],
    prompts: pick(PROMPT_SETS, i).map((p) => ({ ...p })),
  };
}

// Share of matching seed profiles that like each local account.
const INCOMING_LIKE_SHARE = 0.4;

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const db = app.get(DataSource);
  const disk = app.get<StorageDisk>(getDiskToken(PHOTOS_DISK));
  const auth = app.get(AuthService);
  const users = app.get(UsersService);
  const settings = app.get(DatingSettingsService);
  const photos = app.get(PhotosService);
  const discover = app.get(DiscoverRepository);

  // Delete photo files before the rows: rows cascade, files don't.
  const oldKeys = await db.query<{ storage_key: string }[]>(
    `SELECT p.storage_key FROM photos p JOIN users u ON u.id = p.user_id WHERE u.email LIKE $1`,
    [`%@${SEED_DOMAIN}`],
  );
  if (oldKeys.length) await disk.delete(oldKeys.map((row) => row.storage_key));
  const removed = await db.query(`DELETE FROM users WHERE email LIKE $1`, [
    `%@${SEED_DOMAIN}`,
  ]);
  console.log(
    `Removed the previous seed: ${removed[1] ?? 0} people, ${oldKeys.length} photos.`,
  );

  const seeded: { id: string; person: Person }[] = [];
  for (const person of PEOPLE) {
    const email = `${person.name.toLowerCase()}@${SEED_DOMAIN}`;
    await auth.register({
      email,
      password: PASSWORD,
      displayName: person.name,
      dateOfBirth: person.born,
      country: 'NG',
      rulesVersion: CURRENT_RULES_VERSION,
    });
    const [{ id }] = await db.query<{ id: string }[]>(
      `SELECT id FROM users WHERE email = $1`,
      [email],
    );
    await users.updateProfile(id, {
      gender: person.gender,
      interestedIn: person.interestedIn,
      bio: person.bio,
      ...detailsFor(seeded.length),
    });
    await photos.add(id, await readFile(join(PHOTOS, `${person.photo}.jpg`)));
    await settings.updateMine(
      id,
      person.mode === 'agent'
        ? {
            mode: 'agent',
            agentOptIn: true,
            agentConsentVersion: CURRENT_AGENT_CONSENT_VERSION,
          }
        : { mode: person.mode },
    );
    seeded.push({ id, person });
    process.stdout.write(`  ${person.name} (${person.gender})\n`);
  }

  const realUsers = await db.query<
    { id: string; email: string; gender: Gender; interested_in: Gender[] }[]
  >(
    `SELECT u.id, u.email, u.gender, u.interested_in
       FROM users u JOIN dating_settings s ON s.user_id = u.id
      WHERE u.email NOT LIKE $1 AND u.profile_status = 'complete' AND s.mode IS NOT NULL
        AND u.country = 'NG' AND EXISTS (SELECT 1 FROM photos p WHERE p.user_id = u.id)`,
    [`%@${SEED_DOMAIN}`],
  );
  for (const real of realUsers) {
    const fans = seeded.filter(
      ({ person }) =>
        person.interestedIn.includes(real.gender) &&
        real.interested_in.includes(person.gender),
    );
    const likers = fans.filter(
      (_, index) => index % Math.round(1 / INCOMING_LIKE_SHARE) === 0,
    );
    for (const { id } of likers) await discover.like(id, real.id);
    console.log(
      `  ${real.email}: ${fans.length} seed people fit, ${likers.length} already like them`,
    );
  }

  console.log(
    `\nSeeded ${seeded.length} people. Log in as any of them: <name>@${SEED_DOMAIN} / ${PASSWORD}`,
  );
  await app.close();
}

await main();
