/**
 * Demo dataset for a small fictional agency. This is the one place where fixed
 * IDs and emails are allowed: it IS the demo data. Passwords are not part of it: the seed generates them. The seed endpoint
 * only writes what is declared here.
 *
 * All content is English, all names are fictional, all websites use the
 * reserved `.example` TLD. Dates are expressed relative to the week the seed
 * runs in (see DemoDate) so the demo always looks current.
 */

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

import type { CalendarItemType } from '../shared/calendar';
import type { NotificationType } from '../shared/notifications';

export type DemoScope = 'administrative' | 'accounting';
export type DemoStatus = 'planned' | 'in_progress' | 'done';
export type DemoCurrency = 'EUR' | 'TRY' | 'PLN';
export type DemoLevel = 'director' | 'manager' | 'staff';
export type DemoStaffRole = 'ADMIN' | 'EMPLOYEE' | 'ACCOUNTANT';
export type WeekdayName = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

/** A moment relative to the current week: week 0 = this week, -1 = last week, 1 = next week. */
export interface DemoDate {
  week: number;
  day: WeekdayName;
  /** Local time "HH:mm" in DEMO_TIME_ZONE. */
  time: string;
}

export interface DemoOrganization {
  id: string;
  name: string;
  baseCurrency: DemoCurrency;
}

/** Which role card of the public `/demo` page signs in as this account. One account per role. */
export type DemoEntryRole = 'admin' | 'employee' | 'accountant' | 'client';

export interface DemoStaff {
  id: string;
  name: string;
  surname: string;
  email: string;
  role: DemoStaffRole;
  /** Set on the account the demo page signs in as for that role. */
  demoEntry?: DemoEntryRole;
  position: string;
  level?: DemoLevel;
  team?: string;
  /** Monthly gross salary in EUR. */
  monthlySalaryEur: number;
}

export interface DemoClient {
  id: string;
  name: string;
  industry: string;
  email: string;
  /** Set on the account the demo page signs in as for the client role. */
  demoEntry?: DemoEntryRole;
  brandColor: string;
  website: string;
}

/** A point in a month: `monthsAgo` 0 = the current month. */
export interface DemoMonthDay {
  monthsAgo: number;
  /** 1-28, so it exists in every month. */
  day: number;
}

/** A paid entry that the client paid through the portal's demo card form (nothing but the last four digits and the brand is kept). */
export interface DemoCardPayment {
  last4: string;
  brand: 'visa' | 'mastercard';
}

export interface DemoCardEntry extends DemoMonthDay {
  type: 'income' | 'expense';
  /** Missing = "Amount missing": the entry exists but has no amount yet. */
  amount?: number;
  currency?: DemoCurrency;
  status: 'pending' | 'paid';
  /** Only for a paid income entry of a card the client is on: it was paid with the demo card. */
  paidWith?: DemoCardPayment;
}

export interface DemoManualEntry extends DemoMonthDay {
  id: string;
  title: string;
  type: 'income' | 'expense';
  amount: number;
  currency: DemoCurrency;
  status: 'pending' | 'paid';
  note?: string;
}

export interface DemoComment {
  /** Must be a member of the card (staff or the client on the card). */
  by: StaffId | ClientId;
  text: string;
  /** People the text mentions with @Name; each must be on the card. Staff only. */
  mentions?: StaffId[];
  /**
   * Whether the client portal shows this comment. Client-authored comments are always
   * visible; staff comments default to false (internal) unless this is true.
   */
  visibleToClient?: boolean;
}

/** A moment relative to the day the seed runs (1 = tomorrow). Local time "HH:mm" in DEMO_TIME_ZONE. */
export interface DemoRelativeDate {
  daysFromToday: number;
  time: string;
}

export function isRelativeDate(date: DemoDate | DemoRelativeDate): date is DemoRelativeDate {
  return 'daysFromToday' in date;
}

export interface DemoCard {
  /** Document ID of the card. */
  id: string;
  /** May contain `{weekRange}`, which is replaced using `week`. */
  title: string;
  /** Week offset used for `{weekRange}` and for the creation date of weekly work-log cards. */
  week?: number;
  description: string;
  due?: DemoDate | DemoRelativeDate;
  memberIds: (StaffId | ClientId)[];
  scopes?: DemoScope[];
  status?: DemoStatus;
  /** Accounting entries linked to this card (needs the 'accounting' scope). Cards without any show "Amount missing". */
  accounting?: DemoCardEntry[];
  /** Items of the card's checklist, all unchecked. */
  checklist?: string[];
  /** One SVG mock post per caption is uploaded and attached. */
  images?: string[];
  /** Client whose brand colour and name are used on the mock posts (defaults to the list's client). */
  brandClientId?: ClientId;
  /** Slug of the (not uploaded) demo video; rendered as a Yandex Disk link line in the description. */
  video?: string;
  /** Appended as the last line of the description. */
  liveUrl?: string;
  comments?: DemoComment[];
}

export interface DemoList {
  id: string;
  title: string;
  isDone?: boolean;
  clientId?: ClientId;
  cards: DemoCard[];
}

/** A day relative to the current week (week 0 = this week). Calendar items have no time of day. */
export interface DemoCalendarDay {
  week: number;
  day: WeekdayName;
}

export interface DemoCalendarItem {
  id: string;
  title: string;
  description?: string;
  type: CalendarItemType;
  /** Only for tasks. */
  completed?: boolean;
  on: DemoCalendarDay;
  /** Must be a member of the board. */
  by: StaffId;
}

/**
 * A notification that is in somebody's inbox right after the seed. The seed writes the whole (small) set
 * itself, because the triggers ignore the seed's own writes (`lastModifiedBy: null`, `authorId: null`).
 */
export interface DemoNotification {
  recipient: StaffId;
  type: NotificationType;
  /** Id of a seeded card the recipient is on. */
  card: string;
  /** `card_member_added`: who added the recipient to the card. */
  by?: StaffId;
  /** `comment_mention` and `card_comment`: position of the comment in the card's `comments`. */
  comment?: number;
  /** How long before the seed ran it was sent. */
  minutesAgo: number;
  read: boolean;
}

export interface DemoBoard {
  id: string;
  title: string;
  description: string;
  color: string;
  memberIds: StaffId[];
  /** Built-in cover: a `preset:<id>` value from shared/board-backgrounds. */
  background?: string;
  lists: DemoList[];
  calendarItems: DemoCalendarItem[];
}

// ----------------------------------------------------------------------------
// Settings
// ----------------------------------------------------------------------------

/** Weeks start on Monday in this time zone. */
export const DEMO_TIME_ZONE = 'Europe/Warsaw';
export const DEFAULT_DUE_TIME = '17:00';
export const VIDEO_LINK_BASE = 'https://disk.yandex.com/d/demo-';
export const DEMO_EMAIL_DOMAIN = 'spektif.com';

export const DEMO_ORGANIZATION: DemoOrganization = { id: 'spektif', name: 'Spektif Agency', baseCurrency: 'EUR' };

const on = (week: number, day: WeekdayName): DemoCalendarDay => ({ week, day });
const at = (week: number, day: WeekdayName, time: string = DEFAULT_DUE_TIME): DemoDate => ({ week, day, time });

// ----------------------------------------------------------------------------
// People
// ----------------------------------------------------------------------------

export const STAFF_IDS = {
  admin: 'admin',
  elena: 'elena-novak',
  marcus: 'marcus-hale',
  sofia: 'sofia-reyes',
  daniel: 'daniel-brooks',
  arjun: 'arjun-mehta',
  lena: 'lena-fischer',
  tom: 'tom-becker',
  ayla: 'ayla-demir',
  jonas: 'jonas-weber',
  chris: 'chris-morgan',
  leo: 'leo-martins',
  nina: 'nina-kowalski',
  emma: 'emma-clarke',
  ryan: 'ryan-park',
  mila: 'mila-ivanova'
} as const;
export type StaffId = typeof STAFF_IDS[keyof typeof STAFF_IDS];

export const CLIENT_IDS = {
  bella: 'bella-vista',
  glow: 'glow-beauty',
  mira: 'mira-lane',
  velora: 'velora-motors',
  harbor: 'harbor-hotel'
} as const;
export type ClientId = typeof CLIENT_IDS[keyof typeof CLIENT_IDS];

const S = STAFF_IDS;
const C = CLIENT_IDS;

function employee(
  id: StaffId,
  name: string,
  surname: string,
  position: string,
  level: DemoLevel,
  team: string,
  monthlySalaryEur: number,
  role: DemoStaffRole = 'EMPLOYEE',
  demoEntry?: DemoEntryRole
): DemoStaff {
  return {
    id,
    name,
    surname,
    email: `${name}.${surname}@${DEMO_EMAIL_DOMAIN}`.toLowerCase(),
    role,
    position,
    level,
    team,
    monthlySalaryEur,
    ...(demoEntry ? { demoEntry } : {})
  };
}

export const DEMO_ADMIN: DemoStaff = {
  id: S.admin,
  name: 'Alex',
  surname: 'Morgan',
  email: `admin@${DEMO_EMAIL_DOMAIN}`,
  demoEntry: 'admin',
  role: 'ADMIN',
  position: 'Administrator',
  monthlySalaryEur: 7200
};

export const DEMO_EMPLOYEES: DemoStaff[] = [
  employee(S.elena, 'Elena', 'Novak', 'Operations Director', 'director', 'Management', 7000),
  employee(S.marcus, 'Marcus', 'Hale', 'Finance Director', 'director', 'Management', 6500, 'ACCOUNTANT', 'accountant'),
  employee(S.sofia, 'Sofia', 'Reyes', 'Design Team Manager', 'manager', 'Creative', 5200),
  employee(S.daniel, 'Daniel', 'Brooks', 'Production Team Manager', 'manager', 'Production', 5400),
  employee(S.arjun, 'Arjun', 'Mehta', 'Software Team Manager', 'manager', 'Software', 4800),
  employee(S.lena, 'Lena', 'Fischer', 'Senior Graphic Designer', 'staff', 'Creative', 4000, 'EMPLOYEE', 'employee'),
  employee(S.tom, 'Tom', 'Becker', 'Retoucher & Graphic Designer', 'staff', 'Creative', 3100),
  employee(S.ayla, 'Ayla', 'Demir', 'Social Media Designer', 'staff', 'Creative', 2900),
  employee(S.jonas, 'Jonas', 'Weber', 'Lead Videographer', 'staff', 'Production', 4200),
  employee(S.chris, 'Chris', 'Morgan', 'Camera Operator', 'staff', 'Production', 3000),
  employee(S.leo, 'Leo', 'Martins', 'Photographer', 'staff', 'Production', 3200),
  employee(S.nina, 'Nina', 'Kowalski', 'Video Editor', 'staff', 'Production', 3300),
  employee(S.emma, 'Emma', 'Clarke', 'Frontend Developer', 'staff', 'Software', 3400),
  employee(S.ryan, 'Ryan', 'Park', 'Full-stack Developer', 'staff', 'Software', 3600),
  employee(S.mila, 'Mila', 'Ivanova', 'Mobile Developer', 'staff', 'Software', 3000)
];

export const DEMO_CLIENTS: DemoClient[] = [
  {
    id: C.bella, name: 'Bella Vista Trattoria', industry: 'Restaurant',
    email: `bellavista@${DEMO_EMAIL_DOMAIN}`, demoEntry: 'client',
    brandColor: '#B23A48', website: 'https://bellavista.example'
  },
  {
    id: C.glow, name: 'Glow Beauty Studio', industry: 'Beauty center',
    email: `glowbeauty@${DEMO_EMAIL_DOMAIN}`,
    brandColor: '#E8A0BF', website: 'https://glowbeauty.example'
  },
  {
    id: C.mira, name: 'Mira Lane', industry: 'Singer / artist',
    email: `miralane@${DEMO_EMAIL_DOMAIN}`,
    brandColor: '#6C4AB6', website: 'https://miralane.example'
  },
  {
    id: C.velora, name: 'Velora Motors', industry: 'Car brand',
    email: `veloramotors@${DEMO_EMAIL_DOMAIN}`,
    brandColor: '#1F3A5F', website: 'https://veloramotors.example'
  },
  {
    id: C.harbor, name: 'Harbor Hotel & Skyline Lounge', industry: 'Hotel with rooftop bar',
    email: `harborhotel@${DEMO_EMAIL_DOMAIN}`,
    brandColor: '#0E7C7B', website: 'https://harborhotel.example'
  }
];

const clientName = (id: ClientId): string => {
  const client = DEMO_CLIENTS.find(candidate => candidate.id === id);
  if (!client) throw new Error(`Unknown demo client ${id}`);
  return client.name;
};

// ----------------------------------------------------------------------------
// Board 1 - Creative Studio: weekly work log of every client
// ----------------------------------------------------------------------------

type WorkLogWeek = -2 | -1 | 0 | 1;

interface WeeklyWork {
  week: WorkLogWeek;
  staff: StaffId[];
  /** Done weeks: what was delivered. Current week: what is delivered so far. */
  delivered?: string[];
  inProgress?: string[];
  plan?: string[];
  images?: string[];
  video?: string;
  comments?: DemoComment[];
}

const bulletList = (items: string[]): string => items.map(item => `- ${item}`).join('\n');

function toWeeklyCard(clientId: ClientId, work: WeeklyWork): DemoCard {
  const status: DemoStatus = work.week < 0 ? 'done' : work.week === 0 ? 'in_progress' : 'planned';
  let description: string;
  if (work.week < 0) {
    description = `Delivered this week:\n${bulletList(work.delivered ?? [])}`;
  } else if (work.week === 0) {
    description = `Delivered so far:\n${bulletList(work.delivered ?? [])}\n\nIn progress:\n${bulletList(work.inProgress ?? [])}`;
  } else {
    description = `Plan for the week:\n${bulletList(work.plan ?? [])}`;
  }
  return {
    id: `${clientId}-week-${work.week < 0 ? `minus${-work.week}` : work.week === 0 ? '0' : `plus${work.week}`}`,
    title: '{weekRange}',
    week: work.week,
    description,
    // Past weeks are finished work, so they carry no deadline.
    due: work.week >= 0 ? at(work.week, 'Fri') : undefined,
    memberIds: [...work.staff, clientId],
    status,
    images: work.images,
    video: work.video,
    comments: work.comments
  };
}

function workLogList(clientId: ClientId, weeks: WeeklyWork[]): DemoList {
  return {
    id: `work-${clientId}`,
    title: clientName(clientId),
    clientId,
    cards: weeks.map(week => toWeeklyCard(clientId, week))
  };
}

const bellaWork = workLogList(C.bella, [
  {
    week: -2, staff: [S.ayla, S.leo, S.nina],
    delivered: ['Weekly menu posts (3 feed posts)', 'Kitchen reel: pasta made from scratch (45 s)', 'Story set for the weekend brunch'],
    images: ['Weekly menu - Pasta Night', 'Chef special: truffle risotto', 'Weekend brunch is back'],
    video: 'bellavista-kitchen-reel-1'
  },
  {
    week: -1, staff: [S.ayla, S.leo, S.nina, S.tom],
    delivered: ['Weekly menu posts (3 feed posts)', 'Dessert photo set, retouched', 'Kitchen reel: the wood-fired oven (30 s)'],
    images: ['Tiramisu, made fresh daily', 'Wine pairing evening', 'Sunday family lunch'],
    video: 'bellavista-kitchen-reel-2',
    comments: [{ by: S.leo, text: 'Dessert photos are retouched and uploaded. Client asked for a warmer tone on the tiramisu shot.' }]
  },
  {
    week: 0, staff: [S.ayla, S.nina],
    delivered: ['Weekly menu post: seafood special'],
    inProgress: ['Reel: chef plating the signature pasta', 'Story set for the Thursday wine night'],
    images: ['This week: seafood special'],
    comments: [{ by: S.nina, text: 'Plating reel is rough-cut. Waiting for the extra close-up clips from Leo.' }]
  },
  {
    week: 1, staff: [S.ayla, S.leo, S.nina],
    plan: ['Autumn menu launch posts (3 feed posts)', 'Photo session for the new dessert menu', 'Reel: behind the scenes of the Saturday dinner service']
  }
]);

const glowWork = workLogList(C.glow, [
  {
    week: -2, staff: [S.ayla, S.tom, S.nina],
    delivered: ['Before/after post: facial treatment', 'Before/after post: hair colour', 'Treatment promo reel (30 s)'],
    images: ['Before / after: glow facial', 'Before / after: hair colour', 'Autumn skin care offer'],
    video: 'glowbeauty-treatment-promo-1'
  },
  {
    week: -1, staff: [S.ayla, S.tom, S.nina],
    delivered: ['Before/after post: lash lift', 'Staff introduction post', 'Treatment promo reel: massage (25 s)'],
    images: ['Before / after: lash lift', 'Meet our stylists'],
    video: 'glowbeauty-treatment-promo-2'
  },
  {
    week: 0, staff: [S.ayla, S.tom],
    delivered: ['Before/after post: manicure'],
    inProgress: ['Gift card campaign visuals', 'Story set for the loyalty programme'],
    images: ['Before / after: gel manicure'],
    comments: [{ by: S.tom, text: 'Gift card visuals: two colour directions ready for review.' }]
  },
  {
    week: 1, staff: [S.ayla, S.tom, S.nina],
    plan: ['Gift card campaign: 3 feed posts and stories', 'Treatment promo reel: skin peel', 'Monthly newsletter header']
  }
]);

const miraWork = workLogList(C.mira, [
  {
    week: -2, staff: [S.ayla, S.lena, S.nina],
    delivered: ['Tour announcement post (hero artwork)', 'Ticket link story set', 'Behind-the-scenes reel from rehearsals (40 s)'],
    images: ['The tour is on', 'Tickets on sale now', 'Rehearsal week'],
    video: 'miralane-rehearsal-bts-1'
  },
  {
    week: -1, staff: [S.ayla, S.lena, S.nina],
    delivered: ['City-by-city tour date posts (4)', 'Poster for the Riverside Arena show', 'Behind-the-scenes reel: studio session (35 s)'],
    images: ['Riverside Arena poster', 'Tour dates: spring leg', 'Studio session'],
    video: 'miralane-studio-bts-2'
  },
  {
    week: 0, staff: [S.ayla, S.jonas, S.nina],
    delivered: ['Countdown post for the Riverside Arena concert'],
    inProgress: ['Concert day story templates', 'Soundcheck teaser edit'],
    images: ['Riverside Arena: this Thursday'],
    comments: [
      { by: S.jonas, text: 'Three cameras confirmed for Thursday. Soundcheck footage will feed the teaser.' },
      { by: S.nina, text: 'Teaser edit starts as soon as the soundcheck clips arrive.' }
    ]
  },
  {
    week: 1, staff: [S.ayla, S.nina, S.jonas],
    plan: ['Concert recap posts (4)', 'Aftermovie teaser (30 s)', 'Thank-you post for fans']
  }
]);

const veloraWork = workLogList(C.velora, [
  {
    week: -2, staff: [S.lena, S.ayla, S.nina],
    delivered: ['EV launch teaser post #1 (silhouette)', 'Teaser story set', 'Teaser video: first look (20 s)'],
    images: ['Something electric is coming', 'Teaser: the silhouette'],
    video: 'veloramotors-ev-teaser-1'
  },
  {
    week: -1, staff: [S.lena, S.ayla, S.nina],
    delivered: ['EV launch teaser post #2 (headlights)', 'Countdown graphics (5 days to go)', 'Teaser video: sound design (20 s)'],
    images: ['Teaser: the light signature', 'Countdown: 5 days', 'Launch invitation'],
    video: 'veloramotors-ev-teaser-2'
  },
  {
    week: 0, staff: [S.lena, S.ayla, S.nina],
    delivered: ['Launch day announcement post'],
    inProgress: ['Live coverage stories from the launch event', 'Aftermovie rough cut'],
    images: ['The Velora EV is here'],
    comments: [{ by: S.lena, text: 'Launch announcement approved by the client. Event stories go out from the venue on Wednesday.' }]
  },
  {
    week: 1, staff: [S.lena, S.ayla, S.nina],
    plan: ['Launch aftermovie delivery (90 s)', 'Post-launch recap posts (3)', 'Press kit visuals']
  }
]);

const harborWork = workLogList(C.harbor, [
  {
    week: -2, staff: [S.ayla, S.jonas, S.nina],
    delivered: ['Room tour reel: deluxe suite (40 s)', 'Skyline Lounge weekend posts (2)', 'Breakfast buffet photo set'],
    images: ['Wake up in the deluxe suite', 'Skyline Lounge: Friday night', 'Breakfast with a view'],
    video: 'harborhotel-room-tour-1'
  },
  {
    week: -1, staff: [S.ayla, S.jonas, S.nina, S.leo],
    delivered: ['Room tour reel: harbor view double (35 s)', 'Skyline Lounge weekend posts (3)', 'Spa corner photo set'],
    images: ['Harbor view double', 'Skyline Lounge: signature cocktails', 'Spa corner'],
    video: 'harborhotel-room-tour-2'
  },
  {
    week: 0, staff: [S.ayla, S.jonas, S.nina],
    delivered: ['Skyline Lounge weekend post: DJ night announcement'],
    inProgress: ['Night content shoot edit (Friday)', 'Room tour reel: family room'],
    images: ['Skyline Lounge: DJ night'],
    comments: [{ by: S.ayla, text: 'DJ night post is live. Friday shoot footage will drive the weekend reel.' }]
  },
  {
    week: 1, staff: [S.ayla, S.jonas, S.nina],
    plan: ['Night shoot highlight reel (30 s)', 'Skyline Lounge weekend posts (3)', 'Room tour reel: family room']
  }
]);

// ----------------------------------------------------------------------------
// Board 1 - Creative Studio
// ----------------------------------------------------------------------------

const creativeStudio: DemoBoard = {
  id: 'creative-studio',
  title: 'Creative Studio',
  background: 'preset:aurora-green',
  description: 'Design, photo and video work for all clients',
  color: '#8B5CF6',
  memberIds: [S.admin, S.elena, S.marcus, S.sofia, S.daniel, S.lena, S.tom, S.ayla, S.jonas, S.chris, S.leo, S.nina],
  lists: [
    {
      id: 'todo',
      title: 'To Do',
      cards: [
        {
          id: 'logo-glow',
          title: 'New logo design - Glow Beauty Studio',
          description: 'Create a new logo for Glow Beauty Studio. The client wants something softer and more modern, keeping the rose-pink brand colour.',
          due: at(0, 'Fri'),
          memberIds: [S.lena, S.tom, S.sofia, C.glow],
          checklist: ['Moodboard', '3 concepts', 'Client review', 'Final files'],
          comments: [
            { by: S.sofia, text: 'Moodboard is approved internally. @Lena Fischer, please start on the three concepts.', mentions: [S.lena] },
            { by: S.lena, text: 'Two concepts are sketched, the third one is coming tomorrow.', visibleToClient: true },
            { by: C.glow, text: 'Love the softer direction — can concept 2 keep a bit more rose in the mark?' },
            { by: S.sofia, text: 'Internal: do not share pricing ideas with the client yet.' }
          ]
        },
        {
          id: 'strategy-velora',
          title: 'Marketing strategy 2027 - Velora Motors',
          description: 'Yearly social media and content strategy for Velora Motors, built around the EV line. Includes channel mix, content pillars and a quarterly calendar.',
          due: at(1, 'Wed'),
          memberIds: [S.sofia, S.ayla, C.velora],
          comments: [
            { by: S.ayla, text: 'First draft of the content pillars is in the shared folder.', visibleToClient: true },
            { by: C.velora, text: 'Pillars look right. Can we add a dealer-event pillar for Q2?' },
            { by: S.sofia, text: 'Internal note: retainer discussion next week.' }
          ]
        },
        {
          id: 'pitch-northwind',
          title: 'Pitch deck & demo concepts - Northwind Fitness (new lead)',
          description: 'Northwind Fitness is a new lead, not a client yet. Prepare a pitch deck showing what we can offer: a social media package, a brand refresh and a launch video. Include two demo concepts for their first campaign.',
          due: at(0, 'Thu'),
          memberIds: [S.sofia, S.ayla, S.lena],
          comments: [
            { by: S.sofia, text: '@Ayla Demir keep the deck under 12 slides. Pricing goes on the last slide only.', mentions: [S.ayla] },
            { by: S.lena, text: 'Brand refresh slides are done.' }
          ]
        },
        {
          id: 'proofs-glow-gift-cards',
          title: 'Client proofs - Glow Beauty gift card campaign',
          description: 'Send the final gift card visuals to Glow Beauty Studio as a proof set and collect their sign-off.',
          due: { daysFromToday: 1, time: '12:00' },
          memberIds: [S.ayla, S.tom, C.glow]
        },
        {
          id: 'calendar-bella',
          title: 'Instagram content calendar - Bella Vista (next month)',
          description: 'Plan next month\'s Instagram content for Bella Vista Trattoria: weekly menu posts, two reels per week and seasonal specials.',
          due: at(1, 'Mon'),
          memberIds: [S.ayla]
        }
      ]
    },
    {
      id: 'shoots',
      title: 'Shoot Schedule - This Week',
      cards: [
        {
          id: 'shoot-menu-bella',
          title: 'Menu photo shoot - Bella Vista Trattoria',
          description: 'Photograph the new seasonal menu in the restaurant. Natural light, top-down and 45-degree shots of every dish.',
          due: at(0, 'Mon', '11:00'),
          memberIds: [S.leo, S.tom],
          status: 'done',
          images: ['Seasonal menu: pasta', 'Seasonal menu: desserts'],
          brandClientId: C.bella,
          comments: [{ by: S.tom, text: 'Retouching finished, final files are on the card.' }]
        },
        {
          id: 'shoot-launch-velora',
          title: 'Launch event shoot - Velora Motors EV launch',
          description: 'Cover the Velora Motors EV launch event.\nVenue: Velora showroom, main hall.\nCall time: 08:30.\nShot list: car reveal, stage presentation, guest arrivals, interior and detail shots, interviews with the product team.',
          due: at(0, 'Wed', '10:00'),
          memberIds: [S.jonas, S.chris, S.leo, C.velora],
          status: 'in_progress',
          comments: [
            { by: S.jonas, text: 'Gear is packed. Chris takes the stage camera, Leo handles detail shots.', visibleToClient: true },
            { by: S.leo, text: 'I will upload the first selects the same evening.' },
            { by: C.velora, text: 'Please also get a wide shot of the reveal moment for the press kit.' }
          ]
        },
        {
          id: 'shoot-concert-mira',
          title: 'Live concert shoot - Mira Lane at Riverside Arena',
          description: 'Live concert coverage at Riverside Arena.\nSoundcheck: 17:00.\nSetup: 3 cameras (front of house, stage left, handheld).\nAlso: backstage interviews before the show.',
          due: at(0, 'Thu', '19:00'),
          memberIds: [S.jonas, S.chris, S.leo, C.mira],
          status: 'planned',
          comments: [{ by: S.chris, text: 'Battery and card count checked for all three cameras.' }]
        },
        {
          id: 'shoot-night-harbor',
          title: 'Night content shoot - Skyline Lounge (Harbor Hotel)',
          description: 'Night-time content at the Skyline Lounge rooftop bar: ambience and skyline views, the DJ set, and cocktail close-ups.',
          due: at(0, 'Fri', '22:00'),
          memberIds: [S.jonas, S.chris, S.leo, C.harbor],
          status: 'planned'
        },
        {
          id: 'edit-aftermovie',
          title: 'Editing - concert aftermovie',
          description: 'Edit the Mira Lane concert aftermovie (about 3 minutes) from the three camera angles and the backstage interviews.',
          due: at(1, 'Tue'),
          memberIds: [S.nina, S.jonas],
          status: 'planned',
          comments: [{ by: S.nina, text: 'I will start the multicam sync as soon as the footage is ingested.' }]
        }
      ]
    },
    bellaWork,
    glowWork,
    miraWork,
    veloraWork,
    harborWork,
    {
      id: 'done',
      title: 'Done',
      isDone: true,
      cards: [
        {
          id: 'done-business-cards-harbor',
          title: 'Business cards - Harbor Hotel',
          description: 'Business card design for the Harbor Hotel front desk and management team. Print-ready files delivered.',
          due: at(-1, 'Wed'),
          memberIds: [S.lena, S.tom, C.harbor],
          images: ['Business cards: front', 'Business cards: back'],
          brandClientId: C.harbor
        },
        {
          id: 'done-album-cover-mira',
          title: 'Album cover artwork - Mira Lane',
          description: 'Cover artwork and booklet layout for the new album. Final files delivered for vinyl and streaming.',
          due: at(-1, 'Fri'),
          scopes: ['accounting'],
          accounting: [{ type: 'income', amount: 1800, status: 'pending', monthsAgo: 0, day: 12 }],
          memberIds: [S.lena, S.ayla, C.mira],
          images: ['Album cover artwork', 'Booklet spread'],
          brandClientId: C.mira,
          comments: [{ by: S.lena, text: 'Printer confirmed the vinyl proofs look right.' }]
        },
        {
          id: 'done-autumn-glow',
          title: 'Autumn campaign visuals - Glow Beauty Studio',
          description: 'Autumn campaign visuals for Glow Beauty Studio: social posts, in-store poster and gift card artwork.',
          due: at(-2, 'Fri'),
          memberIds: [S.ayla, S.tom, C.glow],
          images: ['Autumn glow campaign', 'Autumn gift cards', 'In-store poster'],
          brandClientId: C.glow
        }
      ]
    }
  ],
  calendarItems: [
    { id: 'studio-shot-list', title: 'Prepare the shot list - Harbor Hotel', type: 'task', on: on(0, 'Wed'), by: S.jonas },
    { id: 'studio-shoot-day', title: 'Shoot day - Velora Motors launch', description: 'Crew call at 07:00, studio and outdoor location.', type: 'event', on: on(0, 'Thu'), by: S.daniel },
    { id: 'studio-delivery-note', title: 'Deliver the menu photos to Bella Vista', description: 'Final retouched set goes out as a download link.', type: 'note', on: on(0, 'Fri'), by: S.sofia },
    { id: 'studio-client-meeting', title: 'Client meeting - Velora Motors', description: 'Review the launch edit and agree on the next campaign.', type: 'event', on: on(1, 'Tue'), by: S.sofia },
    { id: 'studio-backup-footage', title: 'Back up the raw footage', type: 'task', completed: true, on: on(0, 'Mon'), by: S.chris }
  ]
};

// ----------------------------------------------------------------------------
// Board 2 - Software Development
// ----------------------------------------------------------------------------

/** Monthly maintenance retainer: paid for the past months, pending for the current one. Last month's was paid by card in the portal. */
const monthlyMaintenance = (lastMonthPaidWith: DemoCardPayment): DemoCardEntry[] => [
  { type: 'income', amount: 450, status: 'pending', monthsAgo: 0, day: 5 },
  { type: 'income', amount: 450, status: 'paid', monthsAgo: 1, day: 5, paidWith: lastMonthPaidWith },
  { type: 'income', amount: 450, status: 'paid', monthsAgo: 2, day: 5 }
];

const softwareDevelopment: DemoBoard = {
  id: 'software-development',
  title: 'Software Development',
  background: 'preset:software',
  description: 'Websites, apps and maintenance for clients',
  color: '#3B82F6',
  memberIds: [S.admin, S.elena, S.marcus, S.arjun, S.emma, S.ryan, S.mila],
  lists: [
    {
      id: 'todo',
      title: 'To Do',
      cards: [
        {
          id: 'web-harbor',
          title: 'Website - Harbor Hotel (booking + rooms)',
          description: 'New website for Harbor Hotel with room pages, an online booking flow and a simple CMS so the hotel team can update offers.',
          due: at(2, 'Fri'),
          scopes: ['accounting'],
          accounting: [
            { type: 'income', amount: 5000, status: 'paid', monthsAgo: 1, day: 15, paidWith: { last4: '4242', brand: 'visa' } },
            { type: 'income', amount: 5000, status: 'pending', monthsAgo: 0, day: 27 }
          ],
          memberIds: [S.emma, S.ryan, C.harbor],
          checklist: ['Sitemap', 'Design handoff', 'Booking integration', 'CMS', 'Launch'],
          comments: [
            { by: S.emma, text: 'Sitemap is ready for review. Booking flow wireframes follow tomorrow.' },
            { by: S.ryan, text: 'I checked the booking provider API. We can sync availability every 5 minutes.' }
          ]
        },
        {
          id: 'app-bella',
          title: 'Table reservation app - Bella Vista Trattoria',
          description: 'Mobile app for table reservations at Bella Vista Trattoria: pick a date and party size, get a confirmation, and let the restaurant manage tables from a simple admin view.',
          due: at(3, 'Mon'),
          scopes: ['accounting'],
          accounting: [
            { type: 'income', amount: 3200, status: 'paid', monthsAgo: 2, day: 10, paidWith: { last4: '4242', brand: 'visa' } },
            { type: 'income', amount: 1800, status: 'paid', monthsAgo: 1, day: 10, paidWith: { last4: '4444', brand: 'mastercard' } },
            { type: 'income', amount: 2400, status: 'pending', monthsAgo: 0, day: 25 },
            // The final invoice is announced but not priced yet: it shows up without an amount and cannot be paid.
            { type: 'income', status: 'pending', monthsAgo: 0, day: 28 }
          ],
          memberIds: [S.mila, S.ryan, C.bella]
        },
        {
          id: 'portal-velora',
          title: 'Dealer portal UI refresh - Velora Motors',
          description: 'Internal work for an existing client: refresh the dealer portal UI (navigation, stock list, order forms). No client involvement needed until the demo build.',
          due: at(1, 'Thu'),
          memberIds: [S.emma, S.arjun],
          comments: [
            { by: S.arjun, text: 'Scope is the stock list and the order form. Navigation comes in a second step.' },
            { by: S.emma, text: 'New component library setup is done.' }
          ]
        }
      ]
    },
    {
      id: 'maintenance',
      title: 'Maintenance',
      cards: [
        {
          id: 'maintenance-glow',
          title: 'Monthly maintenance - glowbeauty.example',
          description: 'Monthly maintenance of the live Glow Beauty Studio website.',
          scopes: ['accounting'],
          accounting: monthlyMaintenance({ last4: '4242', brand: 'visa' }),
          memberIds: [S.emma, C.glow],
          checklist: ['Updates', 'Backups', 'Uptime report'],
          comments: [{ by: S.emma, text: 'Updates and backups done, uptime report goes out on Friday.' }]
        },
        {
          id: 'maintenance-velora',
          title: 'Monthly maintenance - veloramotors.example',
          description: 'Monthly maintenance of the live Velora Motors website: dependency updates, backups and uptime report.',
          scopes: ['accounting'],
          accounting: monthlyMaintenance({ last4: '4444', brand: 'mastercard' }),
          memberIds: [S.ryan, C.velora]
        }
      ]
    },
    {
      id: 'done',
      title: 'Done',
      isDone: true,
      cards: [
        {
          id: 'done-site-mira',
          title: 'Official website - Mira Lane',
          description: 'Official artist website with tour dates, music, gallery and newsletter signup. Launched.',
          scopes: ['accounting'],
          accounting: [{ type: 'income', amount: 8500, status: 'paid', monthsAgo: 2, day: 14 }],
          memberIds: [S.emma, S.ryan, C.mira],
          liveUrl: 'https://miralane.example'
        },
        {
          id: 'done-site-glow',
          title: 'Booking website - Glow Beauty Studio',
          description: 'Website with online appointment booking for Glow Beauty Studio. Launched.',
          scopes: ['accounting'],
          accounting: [{ type: 'income', amount: 6200, status: 'paid', monthsAgo: 1, day: 14 }],
          memberIds: [S.emma, S.ryan, C.glow],
          liveUrl: 'https://glowbeauty.example'
        },
        {
          id: 'done-site-velora',
          title: 'Corporate website - Velora Motors',
          description: 'Corporate website for Velora Motors with model pages, dealer finder and press area. Launched.',
          scopes: ['accounting'],
          accounting: [{ type: 'income', amount: 12800, status: 'paid', monthsAgo: 0, day: 14 }],
          memberIds: [S.emma, S.ryan, S.arjun, C.velora],
          liveUrl: 'https://veloramotors.example'
        }
      ]
    }
  ],
  calendarItems: [
    { id: 'dev-ssl-renewal', title: 'Renew SSL certificates', description: 'Client sites and the staging server.', type: 'task', completed: true, on: on(0, 'Tue'), by: S.ryan },
    { id: 'dev-handover-notes', title: 'Handover notes - Harbor Hotel website', description: 'Hosting access and the editing guide go to the client with the final invoice.', type: 'note', on: on(0, 'Fri'), by: S.emma },
    { id: 'dev-staging-release', title: 'Staging release - Velora portal', type: 'event', on: on(1, 'Wed'), by: S.arjun }
  ]
};

// ----------------------------------------------------------------------------
// Board 3 - Management (internal, no clients)
// ----------------------------------------------------------------------------

function reportList(id: string, title: string, manager: StaffId, reports: { lastWeek: string; thisWeek: string }): DemoList {
  return {
    id,
    title,
    cards: [
      {
        id: `${id}-report-previous`,
        title: 'Weekly report - {weekRange}',
        week: -1,
        description: reports.lastWeek,
        memberIds: [manager, S.admin]
      },
      {
        id: `${id}-report-current`,
        title: 'Weekly report - {weekRange}',
        week: 0,
        description: reports.thisWeek,
        memberIds: [manager, S.admin],
        comments: id === 'production-updates'
          ? [{ by: S.daniel, text: 'Updated the shoot plan after the venue changed the call time.' }]
          : undefined
      }
    ]
  };
}

const management: DemoBoard = {
  id: 'management',
  title: 'Management',
  background: 'preset:landscape',
  description: 'Leadership meetings, team reports and accounting',
  color: '#10B981',
  memberIds: [S.admin, S.elena, S.marcus, S.sofia, S.daniel, S.arjun],
  lists: [
    {
      id: 'meetings',
      title: 'Meetings',
      cards: [
        {
          id: 'meeting-leadership-sync',
          title: 'Weekly leadership sync',
          description: 'Notes:\n- Shoot schedule for the week is confirmed with all three camera operators.\n- Creative team is at capacity until the Velora launch is delivered.\n- Software team will start the Harbor Hotel website sitemap this week.\nAction: Elena to review hiring plan for a second editor.',
          due: at(0, 'Mon', '10:00'),
          memberIds: [S.admin, S.elena, S.sofia, S.daniel, S.arjun],
          scopes: ['administrative'],
          status: 'done',
          comments: [
            { by: S.elena, text: 'Hiring plan draft will be ready for the next sync.' },
            { by: S.admin, text: 'Thanks. Let us also review equipment costs next time.' }
          ]
        },
        {
          id: 'meeting-invoicing-review',
          title: 'Monthly invoicing review',
          description: 'Review all invoices issued this month, open payments and the retainer schedule for the coming month.',
          due: at(0, 'Fri', '14:00'),
          memberIds: [S.admin, S.marcus, S.elena],
          scopes: ['administrative', 'accounting'],
          comments: [{ by: S.marcus, text: 'Open invoices are listed in the finance sheet. Two payments are overdue.' }]
        },
        {
          id: 'meeting-budget-q1',
          title: 'Q1 2027 budget planning',
          description: 'Plan the Q1 2027 budget: team costs, equipment, software subscriptions and marketing.',
          due: at(1, 'Tue'),
          memberIds: [S.admin, S.marcus],
          scopes: ['administrative', 'accounting'],
        },
        {
          id: 'meeting-client-review-velora',
          title: 'Client review - Velora Motors launch',
          description: 'Review meeting about the Velora Motors EV launch: what went well, open deliverables and follow-up work.',
          due: at(1, 'Thu'),
          memberIds: [S.admin, S.elena, S.daniel],
          scopes: ['administrative']
        }
      ]
    },
    reportList('design-updates', 'Design Team Updates', S.sofia, {
      lastWeek: 'Done this week:\n- Autumn campaign visuals for Glow delivered\n- Album cover artwork approved by Mira Lane\n- Teaser graphics for the Velora EV launch\nBlockers: waiting for client feedback on the Glow logo moodboard.\nNext week: logo concepts, Northwind Fitness pitch deck.',
      thisWeek: 'Done this week:\n- Logo moodboard approved\n- Northwind Fitness pitch deck in progress\n- Launch announcement visuals for Velora\nBlockers: none.\nNext week: finish logo concepts, 2027 strategy draft for Velora.'
    }),
    reportList('production-updates', 'Production Team Updates', S.daniel, {
      lastWeek: 'Done this week:\n- Kitchen and room-tour reels edited and delivered\n- Studio session footage for Mira Lane\nBlockers: one camera body in repair.\nNext week: Bella Vista menu shoot, Velora launch preparation.',
      thisWeek: 'Done this week:\n- Menu shoot for Bella Vista completed\n- Velora launch event covered\nBlockers: concert permit for the backstage area still pending.\nNext week: aftermovie edit, Harbor night shoot follow-up.'
    }),
    reportList('software-updates', 'Software Team Updates', S.arjun, {
      lastWeek: 'Done this week:\n- Maintenance round for the live websites\n- Booking integration spike for Harbor Hotel\nBlockers: none.\nNext week: Harbor sitemap, dealer portal component library.',
      thisWeek: 'Done this week:\n- Harbor sitemap ready for review\n- Dealer portal component library set up\nBlockers: waiting for design handoff for the Harbor booking flow.\nNext week: start the booking flow, reservation app discovery.'
    }),
    {
      id: 'accounting',
      title: 'Accounting',
      cards: [
        {
          id: 'invoice-velora-shoot',
          title: 'Invoice - Velora Motors EV launch shoot',
          description: 'Invoice for the EV launch event shoot, including crew, equipment and post-production.',
          memberIds: [S.marcus],
          scopes: ['accounting'],
          accounting: [{ type: 'income', amount: 6500, status: 'paid', monthsAgo: 0, day: 3 }]
        },
        {
          id: 'purchase-gimbal-lenses',
          title: 'Equipment purchase - gimbal & lenses',
          description: 'New gimbal and two prime lenses for the production team, to be capitalised as equipment.',
          memberIds: [S.marcus, S.daniel],
          scopes: ['administrative', 'accounting'],
          accounting: [{ type: 'expense', amount: 2350, status: 'paid', monthsAgo: 0, day: 2 }]
        },
        {
          id: 'invoice-retainers',
          title: 'Retainer invoices - Bella Vista, Glow, Harbor (this month)',
          description: 'Monthly retainer invoices for Bella Vista Trattoria, Glow Beauty Studio and Harbor Hotel.',
          memberIds: [S.marcus],
          scopes: ['accounting'],
          accounting: [{ type: 'income', amount: 9600, status: 'pending', monthsAgo: 0, day: 25 }]
        }
      ]
    }
  ],
  calendarItems: [
    { id: 'mgmt-leadership-sync', title: 'Leadership sync', description: 'Weekly check-in of the directors and team managers.', type: 'event', on: on(0, 'Mon'), by: S.elena },
    { id: 'mgmt-send-retainers', title: 'Send the monthly retainer invoices', type: 'task', on: on(0, 'Tue'), by: S.admin },
    { id: 'mgmt-budget-review', title: 'Q1 budget review', description: 'Review the Q1 budget with the finance director before it goes to the clients.', type: 'event', on: on(1, 'Thu'), by: S.elena }
  ]
};

export const DEMO_BOARDS: DemoBoard[] = [creativeStudio, softwareDevelopment, management];

// ----------------------------------------------------------------------------
// Notifications that exist right after the seed (a few people, two to four each)
// ----------------------------------------------------------------------------

export const DEMO_NOTIFICATIONS: DemoNotification[] = [
  { recipient: S.lena, type: 'comment_mention', card: 'logo-glow', comment: 0, minutesAgo: 35, read: false },
  { recipient: S.lena, type: 'card_comment', card: 'pitch-northwind', comment: 0, minutesAgo: 3 * 60, read: true },
  { recipient: S.lena, type: 'card_member_added', card: 'pitch-northwind', by: S.sofia, minutesAgo: 26 * 60, read: true },
  { recipient: S.tom, type: 'card_comment', card: 'logo-glow', comment: 1, minutesAgo: 2 * 60, read: false },
  { recipient: S.tom, type: 'card_member_added', card: 'logo-glow', by: S.sofia, minutesAgo: 30 * 60, read: true },
  { recipient: S.tom, type: 'deadline_tomorrow', card: 'proofs-glow-gift-cards', minutesAgo: 20, read: false },
  { recipient: S.ayla, type: 'comment_mention', card: 'pitch-northwind', comment: 0, minutesAgo: 50, read: false },
  { recipient: S.ayla, type: 'card_member_added', card: 'strategy-velora', by: S.sofia, minutesAgo: 5 * 60, read: true },
  { recipient: S.ayla, type: 'deadline_tomorrow', card: 'proofs-glow-gift-cards', minutesAgo: 20, read: false },
  { recipient: S.jonas, type: 'card_comment', card: 'shoot-launch-velora', comment: 1, minutesAgo: 5 * 60, read: true },
  { recipient: S.jonas, type: 'card_member_added', card: 'shoot-night-harbor', by: S.admin, minutesAgo: 24 * 60, read: false },
  { recipient: S.admin, type: 'card_comment', card: 'meeting-invoicing-review', comment: 0, minutesAgo: 90, read: false },
  { recipient: S.admin, type: 'card_member_added', card: 'meeting-client-review-velora', by: S.elena, minutesAgo: 8 * 60, read: true }
];

// ----------------------------------------------------------------------------
// Manual accounting entries (not linked to a card)
// ----------------------------------------------------------------------------

const MONTHS_OF_HISTORY = [0, 1, 2];

export const DEMO_MANUAL_ENTRIES: DemoManualEntry[] = [
  ...MONTHS_OF_HISTORY.map((monthsAgo): DemoManualEntry => ({
    id: `office-rent-${monthsAgo}`, title: 'Office rent', type: 'expense', amount: 2400, currency: 'EUR',
    status: 'paid', monthsAgo, day: 1
  })),
  ...MONTHS_OF_HISTORY.map((monthsAgo): DemoManualEntry => ({
    id: `software-subscriptions-${monthsAgo}`, title: 'Software subscriptions', type: 'expense', amount: 380, currency: 'EUR',
    status: 'paid', monthsAgo, day: 3
  })),
  {
    id: 'istanbul-shoot-crew', title: 'Istanbul shoot crew', type: 'expense', amount: 18000, currency: 'TRY',
    status: 'paid', monthsAgo: 1, day: 12, note: 'Local crew and transport for the Istanbul shoot.'
  },
  {
    id: 'warsaw-workshop', title: 'Warsaw workshop', type: 'income', amount: 7500, currency: 'PLN',
    status: 'paid', monthsAgo: 2, day: 18, note: 'Social media workshop for a Warsaw agency network.'
  },
  {
    id: 'brand-audit-northwind', title: 'Brand audit - Northwind Fitness', type: 'income', amount: 3200, currency: 'EUR',
    status: 'pending', monthsAgo: 0, day: 20
  },
  {
    id: 'photo-licensing', title: 'Photo licensing - Harbor Hotel', type: 'income', amount: 1850, currency: 'EUR',
    status: 'pending', monthsAgo: 1, day: 27, note: 'Invoice sent, payment overdue.'
  }
];
