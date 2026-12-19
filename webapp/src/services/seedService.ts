import { db, getSeedVersion, setSeedVersion } from '../db/db';
import { hashPassword } from '../lib/crypto';
import { withAssetBase } from '../lib/asset';
import { Event, EventTicket, Post, User } from '../models';
import type { EventCategory, Role } from '../models';
import { CATEGORY_SEED_IMAGES, CATEGORY_SEED_VIDEOS, SEED_AVATARS, SEED_BANNERS, WALLPAPER_IMAGES, WALLPAPER_VIDEOS } from './seedMedia';

export const SEED_VERSION = 'v9';

const SEED_PASSWORD = 'demo123';
const DAY_MS = 86_400_000;
const RANDOM_SEED = 42;
const HOUR_MS = 3_600_000;

type Row = Record<string, unknown>;

interface Person {
  uid: string;
  name: string;
  bio: string;
  email: string;
}

interface AuthRow {
  uid: string;
  email: string;
  passwordHash: string;
}

interface SeedEvent {
  title: string;
  category: EventCategory;
  dayOffset: number;
  venue: string;
  prices: number[];
  capacities: number[];
  featured: boolean;
  featuredDays: number;
}

interface EventGroup {
  ownerId: string;
  events: SeedEvent[];
}

function person(uid: string, name: string, bio: string, email: string): Person {
  return { uid, name, bio, email };
}

function E(
  title: string,
  category: EventCategory,
  dayOffset: number,
  venue: string,
  prices: number[],
  capacities: number[],
  featured: boolean,
  featuredDays: number,
): SeedEvent {
  return { title, category, dayOffset, venue, prices, capacities, featured, featuredDays };
}

const ADMIN: Person = person(
  'admin-1',
  'EventHub Admin',
  'EventHub platform administrator.',
  'admin@eventhub.app',
);

/** Attendee and organizer are merged: everyone is a `user`, admins stay `admin`. */
const USER_ROLES: Role[] = ['user'];

const ADMIN_ROLES: Role[] = ['admin', 'user'];

const ORGANIZERS: Person[] = [
  person('org-1', 'Kwame Asante', 'Event planner & MC in Accra. 5+ years experience.', 'kwame@eventhub.app'),
  person('org-2', 'Ama Mensah', 'Wedding & party decorator. Making your special day beautiful.', 'ama@eventhub.app'),
  person('org-3', 'Kofi Adjei', 'Corporate event specialist. Conferences, galas & team building.', 'kofi@eventhub.app'),
  person('org-4', 'Akua Boateng', 'Funeral & celebration of life coordinator.', 'akua@eventhub.app'),
  person('org-5', 'Yaw Owusu', 'Social events & concert promoter. Accra nightlife.', 'yaw@eventhub.app'),
  person('org-6', 'Efua Sutherland', "Children's party specialist & face painter.", 'efua@eventhub.app'),
  person('org-7', 'Nana Ofori', 'Sports event organizer. Marathons, tournaments, galas.', 'nana.o@eventhub.app'),
  person('org-8', 'Abena Pokua', 'Food & drink festival curator. Taste of Ghana.', 'abena@eventhub.app'),
  person('org-9', 'Kwesi Mensah', 'Music producer & live event sound engineer.', 'kwesi@eventhub.app'),
  person('org-10', 'Adjoa Wiredu', 'Art & culture exhibition curator. Gallery events.', 'adjoa@eventhub.app'),
];

const ATTENDEES: Person[] = [
  person('att-1', 'Nana Agyeman', 'Love attending social events and live music.', 'nana@eventhub.app'),
  person('att-2', 'Esi Mensah', 'Corporate professional. Conferences & networking.', 'esi@eventhub.app'),
  person('att-3', 'Kojo Frimpong', 'Fun-loving. Comedy shows, concerts, weddings.', 'kojo@eventhub.app'),
  person('att-4', 'Adwoa Nyarko', 'Always the first to RSVP!', 'adwoa@eventhub.app'),
  person('att-5', 'Yaw Boateng', 'Social butterfly. Events in every region.', 'yaw.b@eventhub.app'),
  person('att-6', 'Ama Darko', 'Foodie. Love food festivals and brunch events.', 'ama.d@eventhub.app'),
  person('att-7', 'Kwabena Osei', 'Sports fanatic. Marathons and match days.', 'kwabena@eventhub.app'),
  person('att-8', 'Efua Ansah', 'Art lover. Gallery openings and cultural nights.', 'efua.a@eventhub.app'),
  person('att-9', 'Yaa Asantewaa', 'Teacher. School events and community gatherings.', 'yaa@eventhub.app'),
  person('att-10', 'Osei Bonsu', 'Tech entrepreneur. Startup events and hackathons.', 'osei@eventhub.app'),
];

/**
 * Extra profiles that exist purely to be followable â€” feed recommendations.
 * `kind` only describes how they appear in the follow graph (roles are the
 * same `user` role for everyone).
 */
const CREATORS: Array<{ person: Person; kind: 'organizer' | 'attendee' }> = [
  { person: person('org-11', 'Selorm Agbeko', 'Event photographer & content creator. Accra and beyond.', 'selorm@eventhub.app'), kind: 'organizer' },
  { person: person('org-12', 'Naa Dedei Tetteh', 'MC and host for corporate shows, weddings and launches.', 'naa.d@eventhub.app'), kind: 'organizer' },
  { person: person('att-11', 'Fiifi Quartey', 'Dancehall and afrobeats nights. Always on the guest list.', 'fiifi@eventhub.app'), kind: 'attendee' },
  { person: person('att-12', 'Nana Ama Serwaa', 'Fashion stylist. Weddings, launches and red carpets.', 'serwaa@eventhub.app'), kind: 'attendee' },
  { person: person('att-13', 'Emmanuel Tetteh', 'Videographer for events across Accra.', 'emma.t@eventhub.app'), kind: 'attendee' },
  { person: person('att-14', 'Sandra Otoo', 'Brunches, pop-ups and art fairs every weekend.', 'sandra@eventhub.app'), kind: 'attendee' },
];

interface FollowEdge {
  followerId: string;
  followingId: string;
}

/**
 * Deterministic follow graph: it gives the Home feed a populated "Following"
 * tab for every demo account except `att-14`, a brand-new profile that follows
 * nobody â€” so the "people to follow" recommendation state is reachable.
 */
function buildFollowEdges(): FollowEdge[] {
  const keys = new Set<string>();
  const edges: FollowEdge[] = [];
  const add = (followerId: string, followingId: string) => {
    if (followerId === followingId) return;
    const key = `${followerId}|${followingId}`;
    if (keys.has(key)) return;
    keys.add(key);
    edges.push({ followerId, followingId });
  };

  const orgIds = [
    ...ORGANIZERS.map((p) => p.uid),
    ...CREATORS.filter((c) => c.kind === 'organizer').map((c) => c.person.uid),
  ];
  const attIds = [
    ...ATTENDEES.map((p) => p.uid),
    ...CREATORS.filter((c) => c.kind === 'attendee').map((c) => c.person.uid),
  ];

  // Attendees follow three organizers plus a friend (att-14 follows nobody).
  attIds.forEach((uid, i) => {
    if (uid === 'att-14') return;
    add(uid, orgIds[(2 * i) % orgIds.length]);
    add(uid, orgIds[(2 * i + 5) % orgIds.length]);
    add(uid, orgIds[(2 * i + 9) % orgIds.length]);
    add(uid, attIds[(i + 1) % attIds.length]);
    if (i % 2 === 0) add(uid, attIds[(i + 4) % attIds.length]);
  });

  // Organizers follow peers and a few attendees back.
  orgIds.forEach((uid, i) => {
    add(uid, orgIds[(i + 1) % orgIds.length]);
    add(uid, orgIds[(i + 4) % orgIds.length]);
    if (i % 2 === 0) add(uid, attIds[(i * 3) % attIds.length]);
  });

  return edges;
}

/** Mirror the seeded follow graph onto the users' follower/following counters. */
function applyFollowCounts(userRows: Row[], edges: FollowEdge[]): void {
  const followers = new Map<string, number>();
  const following = new Map<string, number>();
  for (const edge of edges) {
    followers.set(edge.followingId, (followers.get(edge.followingId) ?? 0) + 1);
    following.set(edge.followerId, (following.get(edge.followerId) ?? 0) + 1);
  }
  for (const row of userRows) {
    const uid = String(row.uid ?? '');
    row.followers = followers.get(uid) ?? 0;
    row.following = following.get(uid) ?? 0;
  }
}

const EVENT_GROUPS: EventGroup[] = [
  {
    ownerId: 'org-1',
    events: [
      E('Accra Music Festival 2026', 'social', 14, 'Black Star Square, Greater Accra', [50, 150], [500, 100], true, 7),
      E('Kwame & Abena Wedding', 'wedding', 21, 'La Palm Royal Beach Hotel, Greater Accra', [100], [200], false, 0),
      E('Traditional Naming Ceremony', 'wedding', 3, 'East Legon, Greater Accra', [0, 20], [100, 60], false, 0),
      E('Highlife Night Live', 'social', 12, 'National Theatre, Greater Accra', [80, 200], [600, 80], true, 10),
      E('Community Fun Fair', 'social', 18, 'Tema Community 1, Greater Accra', [0, 15], [1000, 200], false, 0),
      E('Kofi & Akosua Engagement', 'wedding', 25, 'MÃ¶venpick Ambassador Hotel, Greater Accra', [150], [150], false, 0),
      E('Independence Day Celebration', 'social', 200, 'Independence Square, Greater Accra', [30, 100], [800, 200], true, 14),
      E('Jazz & Wine Evening', 'social', 9, 'One11 Hotel, Greater Accra', [120], [100], false, 0),
      E('Traditional Outdooring', 'wedding', 15, 'Airport Residential, Greater Accra', [0], [80], false, 0),
      E('New Year Beach Party', 'social', 120, 'Bojo Beach Resort, Greater Accra', [60, 150], [400, 60], true, 30),
    ],
  },
  {
    ownerId: 'org-2',
    events: [
      E('Wedding Decor Showcase 2026', 'wedding', 28, 'Kempinski Hotel, Greater Accra', [40], [100], false, 0),
      E('Ama & Kweku White Wedding', 'wedding', 35, 'Tema Golf Club, Greater Accra', [200], [200], false, 0),
      E('Kids Birthday Bash', 'social', 11, 'Happy Land Indoor Play, Greater Accra', [25, 50], [30, 100], false, 0),
      E('Garden Party & Networking', 'social', 5, 'Labadi Beach Hotel, Greater Accra', [0], [150], false, 0),
      E('Floral Arrangement Workshop', 'corporate', 10, 'British Council, Greater Accra', [80], [40], false, 0),
      E('Naa & Tetteh Traditional Wedding', 'wedding', 40, 'Legon Botanical Gardens, Greater Accra', [50, 100], [200, 50], false, 0),
      E('Bridal Shower Bonanza', 'social', 16, 'Villa Monticello Hotel, Greater Accra', [30], [60], false, 0),
      E('Graduation Celebration', 'social', 32, 'Ghana Academy of Sciences, Greater Accra', [25], [120], false, 0),
      E('Easter Brunch & Social', 'social', 195, 'Sands Beach Resort, Central', [80, 150], [100, 30], false, 0),
      E('Ama & Kweku Trad. Wedding', 'wedding', 30, 'Osu Oxford Street, Greater Accra', [75], [300], true, 20),
    ],
  },
  {
    ownerId: 'org-3',
    events: [
      E('Ghana Tech Summit 2026', 'corporate', 30, 'Kempinski Hotel, Greater Accra', [200, 500, 50], [300, 50, 100], true, 14),
      E('Corporate Leadership Retreat', 'corporate', 45, 'MÃ¶venpick Hotel, Ashanti', [300, 1200], [80, 20], false, 0),
      E('Digital Marketing Masterclass', 'corporate', 14, 'Impact Hub Accra, Greater Accra', [150], [60], false, 0),
      E('Startup Pitch Night', 'corporate', 22, 'Ghana Tech Lab, Greater Accra', [0, 50], [200, 30], false, 0),
      E('Annual Banking Conference', 'corporate', 50, 'Labadi Beach Hotel, Greater Accra', [350, 750], [150, 40], true, 21),
      E('Healthcare Innovation Forum', 'corporate', 38, 'Korle Bu Conf. Hall, Greater Accra', [100], [80], false, 0),
      E('HR & People Mgmt Workshop', 'corporate', 17, 'Golden Tulip Hotel, Greater Accra', [200], [50], false, 0),
      E('Sustainability & ESG Summit', 'corporate', 60, 'Kempinski Hotel, Greater Accra', [250, 600], [100, 25], true, 30),
      E('Business Networking Breakfast', 'corporate', 8, 'Marriott Hotel, Greater Accra', [80], [40], false, 0),
      E('Fintech Ghana Conference', 'corporate', 42, 'Accra Intl. Conference Centre', [150, 400], [200, 50], false, 0),
    ],
  },
  {
    ownerId: 'org-4',
    events: [
      E('Celebration of Life: Nana A.', 'funeral', 7, 'National Theatre, Greater Accra', [0], [400], false, 0),
      E('Family Reunion & Graduation', 'social', 25, 'Kumasi Sports Hotel, Ashanti', [30, 10], [100, 50], false, 0),
      E('Mama Afia Memorial Service', 'funeral', 14, 'Ohene Djan Stadium, Greater Accra', [0], [500], false, 0),
      E('Bereavement Support Brunch', 'funeral', 35, 'Kempinski Hotel, Greater Accra', [50], [80], false, 0),
      E('Family Thanksgiving Gathering', 'social', 42, 'Lashibi Community Hall, Greater Accra', [20], [150], false, 0),
      E('Uncle Kwaku Final Rites', 'funeral', 10, 'Maamobi Sports Complex, Greater Accra', [0, 15], [300, 100], false, 0),
      E('Heritage & Culture Celebration', 'social', 28, 'Centre for National Culture, Ashanti', [40], [200], false, 0),
      E('Community Fundraiser Gala', 'social', 55, 'Labadi Beach Hotel, Greater Accra', [100, 250], [100, 30], true, 21),
      E('50th Birthday Celebration', 'social', 20, 'Alisa Hotel North Ridge, Greater Accra', [60], [120], false, 0),
      E('Auntie Grace Remembrance', 'funeral', 65, 'Holy Spirit Cathedral, Greater Accra', [0], [250], false, 0),
    ],
  },
  {
    ownerId: 'org-5',
    events: [
      E('Afrobeats Night with Sarkodie', 'social', 10, 'Grand Arena, Greater Accra', [80, 1000], [800, 20], true, 5),
      E('Comedy Night: Laugh Out Accra', 'social', 18, 'Golden Tulip Hotel, Greater Accra', [60, 120], [250, 30], false, 0),
      E('Reggae Roots Revival', 'social', 24, 'Bukom Boxing Arena, Greater Accra', [50], [500], false, 0),
      E('Fashion Week Ghana', 'corporate', 50, 'Accra Intl. Conference Centre', [100, 300], [200, 50], true, 30),
      E('Hiplife Block Party', 'social', 8, 'Osu Oxford Street, Greater Accra', [20], [1000], false, 0),
      E('Acoustic Sunset Sessions', 'social', 13, 'Sky Bar, Greater Accra', [40], [80], false, 0),
      E('Ghana Movie Premiere Night', 'social', 22, 'Silverbird Cinemas, Greater Accra', [60], [300], false, 0),
      E('Salsa Night & Dance Social', 'social', 6, 'Mango House Restaurant, Greater Accra', [30], [60], false, 0),
      E('Throwback Friday Party', 'social', 37, 'Plot 7, Greater Accra', [40, 100], [300, 50], false, 0),
      E('New Year Countdown Concert', 'social', 127, 'Independence Square, Greater Accra', [100, 300, 500], [2000, 200, 50], true, 60),
    ],
  },
  {
    ownerId: 'org-6',
    events: [
      E('Princess Birthday Extravaganza', 'social', 12, 'Happy Land Indoor Play, Greater Accra', [25], [40], false, 0),
      E('Superhero Academy Party', 'social', 19, 'Bouncy Castle World, Greater Accra', [30], [50], false, 0),
      E('Under-the-Sea Birthday Bash', 'social', 26, 'La Palm Royal Beach Hotel, Greater Accra', [40], [30], false, 0),
      E('Dinosaur Adventure Party', 'social', 33, 'Accra Zoo, Greater Accra', [20, 35], [60, 20], false, 0),
      E('Unicorn Magic Party', 'social', 40, 'Golden Tulip Hotel, Greater Accra', [35], [35], false, 0),
      E('Pirate Treasure Hunt Party', 'social', 47, 'Labadi Beach Hotel, Greater Accra', [25], [40], false, 0),
      E('Frozen Winter Wonderland', 'social', 54, 'MÃ¶venpick Hotel, Greater Accra', [45], [30], false, 0),
      E('Lego Building Birthday', 'social', 61, 'East Legon Community Centre', [20], [50], false, 0),
      E('Carnival Costume Kids Party', 'social', 180, 'National Theatre, Greater Accra', [15, 30], [100, 30], false, 0),
      E('End-of-Year Kids Disco', 'social', 270, 'Kempinski Hotel, Greater Accra', [25, 50], [80, 20], false, 0),
    ],
  },
  {
    ownerId: 'org-7',
    events: [
      E('Accra Marathon 2026', 'social', 60, 'Independence Square, Greater Accra', [50, 100], [2000, 200], true, 30),
      E('Charity Football Match', 'social', 14, 'Ohene Djan Sports Stadium, Greater Accra', [10, 30], [500, 100], false, 0),
      E('Corporate Golf Tournament', 'corporate', 30, 'Tema Golf Club, Greater Accra', [200], [60], true, 14),
      E('Basketball 3x3 Championship', 'social', 21, 'Bukom Arena, Greater Accra', [15], [200], false, 0),
      E('Swimming Gala', 'social', 28, 'Poolside Resort, Greater Accra', [20], [100], false, 0),
      E('Inter-Company Sports Day', 'corporate', 35, 'Legon Sports Stadium, Greater Accra', [30], [300], false, 0),
      E('Cycling Tour of Greater Accra', 'social', 42, 'Osu to Tema Beach Road', [40], [150], false, 0),
      E('Boxing Night: Ghana vs Nigeria', 'social', 49, 'Bukom Boxing Arena, Greater Accra', [100, 500], [300, 50], true, 21),
      E('Kids Sports Camp', 'social', 90, 'Ashesi University Grounds, Greater Accra', [25], [80], false, 0),
      E('New Year Fun Run 5K', 'social', 130, 'Labadi Beach to Osu, Greater Accra', [20, 40], [500, 100], false, 0),
    ],
  },
  {
    ownerId: 'org-8',
    events: [
      E('Taste of Ghana Food Festival', 'social', 21, 'Labadi Beach Hotel, Greater Accra', [50, 100], [500, 100], true, 14),
      E('Wine & Cheese Tasting Night', 'social', 14, 'One11 Hotel, Greater Accra', [120], [60], false, 0),
      E('Street Food Saturday', 'social', 7, 'Osu Oxford Street, Greater Accra', [0, 15], [1000, 200], false, 0),
      E('Jollof Rice War Competition', 'social', 28, 'National Theatre, Greater Accra', [30, 80], [400, 60], true, 7),
      E('Brunch & Bubbles', 'social', 10, 'MÃ¶venpick Hotel, Greater Accra', [150], [80], false, 0),
      E('Chocolate & Dessert Festival', 'social', 35, 'Kempinski Hotel, Greater Accra', [60], [200], false, 0),
      E('Cooking Masterclass with Chef', 'corporate', 18, 'Alisa Hotel North Ridge, Greater Accra', [200], [30], false, 0),
      E('Beach BBQ & Seafood Fest', 'social', 25, 'Bojo Beach Resort, Greater Accra', [40, 80], [300, 50], false, 0),
      E('Ghana Coffee Festival', 'social', 42, 'Impact Hub Accra, Greater Accra', [30], [120], false, 0),
      E("New Year's Eve Gala Dinner", 'social', 128, 'Marriott Hotel, Greater Accra', [250, 500], [100, 20], true, 30),
    ],
  },
  {
    ownerId: 'org-9',
    events: [
      E('Gospel Night of Worship', 'social', 15, 'National Theatre, Greater Accra', [30, 80], [600, 100], false, 0),
      E('Hiplife Old School Reunion', 'social', 22, 'Bukom Boxing Arena, Greater Accra', [50], [500], true, 7),
      E('Acoustic Unplugged Session', 'social', 8, 'Sky Bar, Greater Accra', [40], [80], false, 0),
      E('DJ Battle Night', 'social', 16, 'Plot 7, Greater Accra', [30, 80], [300, 40], false, 0),
      E('Live Band Thursdays', 'social', 11, 'Mango House Restaurant, Greater Accra', [25], [100], false, 0),
      E('Ghana Music Awards Pre-Party', 'social', 45, 'Kempinski Hotel, Greater Accra', [100, 300], [200, 50], true, 14),
      E('Kidifest Family Concert', 'social', 60, 'Accra International Conference Centre', [20, 50], [800, 200], false, 0),
      E('Poetry & Spoken Word Night', 'social', 30, 'Alliance FranÃ§aise, Greater Accra', [25], [100], false, 0),
      E('International Jazz Day Concert', 'social', 210, 'National Theatre, Greater Accra', [80, 200], [400, 80], false, 0),
      E('Christmas Carol Concert', 'social', 115, 'Holy Spirit Cathedral, Greater Accra', [0, 50], [500, 100], false, 0),
    ],
  },
  {
    ownerId: 'org-10',
    events: [
      E('Contemporary Art Exhibition', 'social', 20, 'Gallery 1957, Greater Accra', [20], [80], false, 0),
      E('Photography Workshop & Walk', 'corporate', 14, 'Osu Heritage Trail, Greater Accra', [40], [30], false, 0),
      E('Kente Weaving Demo & Market', 'social', 28, 'Centre for National Culture, Ashanti', [10], [200], false, 0),
      E('Film Screening: Ghanaian Cinema', 'social', 10, 'Silverbird Cinemas, Greater Accra', [25], [150], false, 0),
      E('Art & Wine Night', 'social', 17, 'Alliance FranÃ§aise, Greater Accra', [60], [60], false, 0),
      E('Sculpture in the Park', 'social', 35, 'Legon Botanical Gardens, Greater Accra', [15], [100], false, 0),
      E('Cultural Dance Showcase', 'social', 42, 'National Theatre, Greater Accra', [20, 50], [300, 60], true, 14),
      E('Creative Writing Workshop', 'corporate', 25, 'British Council, Greater Accra', [30], [40], false, 0),
      E('Poetry Slam Championship', 'social', 49, 'Bukom Arena, Greater Accra', [25, 60], [200, 40], false, 0),
      E('Year-End Art Gala', 'social', 120, 'Kempinski Hotel, Greater Accra', [80, 200], [100, 30], true, 30),
    ],
  },
];

const TIER_NAMES = ['Regular', 'VIP', 'Premium', 'Student', 'Table'];
const PHONE_PREFIXES = ['024', '025', '026', '027', '050', '054', '055', '059'];
const COMPANY_NAMES = [
  'MTN Ghana',
  'Ecobank Ghana',
  'Vodafone Ghana',
  'Kasapreko Company',
  'AngloGold Ashanti',
  'Deloitte Ghana',
  'Google Ghana',
  'Tullow Ghana',
];
const FUNERAL_GROUPS = [
  'Abetifi Presbyterian Church',
  'Kwahu Family Union',
  'Ashanti Church Choir',
  'Ofori Atta Family',
  'Temma Community Group',
];
const SOCIAL_TABLES = [
  'Table 1',
  'Table 2',
  'Table 3',
  'Legon Friends',
  'Auntie Naa Table',
  'Class of 2015',
];
const JOB_TITLES = ['Manager', 'Analyst', 'Coordinator', 'Director', 'Engineer', 'Consultant'];
const ORGANIZATIONS: Record<EventCategory, string[]> = {
  wedding: [],
  funeral: FUNERAL_GROUPS,
  corporate: COMPANY_NAMES,
  social: SOCIAL_TABLES,
  concert: [],
  sports: [],
  religious: [],
  other: [],
};
/** Video posts rotate through the bundled clips (see `public/seed/videos/`). */
const POST_VIDEO_MEDIA = [...WALLPAPER_VIDEOS];

function makeRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextInt(rand: () => number, count: number): number {
  return Math.floor(rand() * count);
}

function pick(values: string[], rand: () => number): string {
  return values[nextInt(rand, values.length)];
}

function hashText(value: string): number {
  let h = 5381;
  for (let i = 0; i < value.length; i++) {
    h = (Math.imul(h, 33) ^ value.charCodeAt(i)) >>> 0;
  }
  return h;
}

function tierName(count: number, index: number): string {
  if (count === 1) return 'General';
  return index < TIER_NAMES.length ? TIER_NAMES[index] : `Tier ${index + 1}`;
}

function latitudeFor(venue: string): number {
  if (venue.includes('Kumasi') || venue.includes('Ashanti')) return 6.6885;
  if (venue.includes('Central')) return 5.1054;
  return 5.6037 + (hashText(venue) % 100) / 1000;
}

function longitudeFor(venue: string): number {
  if (venue.includes('Kumasi') || venue.includes('Ashanti')) return -1.6244;
  if (venue.includes('Central')) return -1.2466;
  return -0.187 + (hashText(venue) % 100) / 1000;
}

function seedMediaPool(
  map: Record<string, string[]>,
  category: EventCategory,
): string[] {
  return map[category] ?? [];
}

function coverFor(category: EventCategory, index: number): string {
  const pool = seedMediaPool(CATEGORY_SEED_IMAGES, category);
  const effective = pool.length > 0 ? pool : WALLPAPER_IMAGES;
  return effective[index % effective.length] ?? WALLPAPER_IMAGES[0];
}

function seedUsername(email: string): string {
  const local = (email.split('@')[0] ?? 'user').toLowerCase().replace(/[^a-z0-9._]/g, '');
  const cleaned = local.replace(/^[._]+|[._]+$/g, '');
  return (cleaned.length >= 3 ? cleaned : `user${cleaned}`).slice(0, 24);
}

function seedUserRow(p: Person, roles: Role[], index: number, now: Date): Row {
  const avatar = SEED_AVATARS[index % SEED_AVATARS.length] ?? '/seed/images/social-party-group.webp';
  const banner = SEED_BANNERS[index % SEED_BANNERS.length] ?? avatar;
  const user = new User({
    uid: p.uid,
    name: p.name,
    username: seedUsername(p.email),
    email: p.email,
    roles,
    bio: p.bio,
    avatarUrl: avatar,
    bannerUrl: banner,
    profileVisibility: 'public',
    messagePermission: 'everyone',
    createdAt: now,
  });
  return user.toMap();
}

function seedEventRow(
  id: string,
  ownerId: string,
  spec: SeedEvent,
  now: Date,
  rand: () => number,
  index: number,
  featuredVideos: Record<string, number>,
): Row {
  const date = new Date(now.getTime() + (spec.dayOffset + nextInt(rand, 3)) * DAY_MS);
  const ticketTypes = spec.prices.map(
    (price, index) =>
      new EventTicket({
        name: tierName(spec.prices.length, index),
        price,
        capacity: spec.capacities[index],
      }),
  );
  // The first two featured events in each category get a muted hero video;
  // everything else uses a still cover (cheap to render in dense grids).
  const categoryVideos = seedMediaPool(CATEGORY_SEED_VIDEOS, spec.category);
  const used = featuredVideos[spec.category] ?? 0;
  const useVideoCover = spec.featured && categoryVideos.length > 0 && used < 2;
  if (useVideoCover) featuredVideos[spec.category] = used + 1;
  const cover = useVideoCover
    ? categoryVideos[used % categoryVideos.length]
    : coverFor(spec.category, index);
  const mediaUrls = [cover];
  const categoryImages = seedMediaPool(CATEGORY_SEED_IMAGES, spec.category);
  const extraPool = categoryImages.length > 0 ? categoryImages : WALLPAPER_IMAGES;
  const extraMedia = nextInt(rand, 2);
  for (let i = 1; i <= extraMedia; i++) {
    const candidate = extraPool[(hashText(id) + i) % extraPool.length];
    if (candidate && !mediaUrls.includes(candidate)) mediaUrls.push(candidate);
  }
  const featuredUntil =
    spec.featuredDays > 0
      ? new Date(now.getTime() + spec.featuredDays * DAY_MS).toISOString()
      : undefined;
  const model = new Event({
    id,
    ownerId,
    title: spec.title,
    category: spec.category,
    date,
    venue: spec.venue,
    lat: latitudeFor(spec.venue),
    lng: longitudeFor(spec.venue),
    ticketTypes,
    status: 'published',
    coverImageUrl: cover,
    mediaUrls,
    featured: spec.featured,
    featuredUntil,
  });
  return { ...model.toMap(), id };
}

interface EventMeta {
  id: string;
  ownerId: string;
  spec: SeedEvent;
}

function buildEventRows(now: Date, rand: () => number): { rows: Row[]; meta: EventMeta[] } {
  const rows: Row[] = [];
  const meta: EventMeta[] = [];
  const featuredVideos: Record<string, number> = {};
  let counter = 1;
  for (const group of EVENT_GROUPS) {
    for (const spec of group.events) {
      const id = `seed-${counter}`;
      const index = counter - 1;
      counter += 1;
      rows.push(seedEventRow(id, group.ownerId, spec, now, rand, index, featuredVideos));
      meta.push({ id, ownerId: group.ownerId, spec });
    }
  }
  return { rows, meta };
}

function buildBookingRows(meta: EventMeta[], now: Date, rand: () => number): {
  registrations: Row[];
  bookings: Row[];
} {
  const registrations: Row[] = [];
  const bookings: Row[] = [];
  let counter = 1;
  const bookable = meta.slice(0, 15);
  for (const item of bookable) {
    const ticketName = tierName(item.spec.prices.length, 0);
    const attendeeCount = 2 + nextInt(rand, 3);
    for (let i = 0; i < attendeeCount && i < ATTENDEES.length; i++) {
      const attendee = ATTENDEES[i];
      const regId = `reg-${counter}`;
      const bookingId = `bk-${counter}`;
      const registeredAt = new Date(now.getTime() - nextInt(rand, 5) * DAY_MS).toISOString();
      const bookedAt = new Date(now.getTime() - nextInt(rand, 5) * DAY_MS).toISOString();
      const orgOptions = ORGANIZATIONS[item.spec.category];
      registrations.push({
        id: regId,
        eventId: item.id,
        userId: attendee.uid,
        fullName: attendee.name,
        ticketType: ticketName,
        phone: `${pick(PHONE_PREFIXES, rand)} ${nextInt(rand, 900) + 100} ${nextInt(rand, 9000) + 1000}`,
        organization: orgOptions.length > 0 ? pick(orgOptions, rand) : '',
        jobTitle: item.spec.category === 'corporate' ? pick(JOB_TITLES, rand) : '',
        gender: i % 2 === 0 ? 'Male' : 'Female',
        attendeeType: 'Guest',
        createdAt: registeredAt,
      });
      bookings.push({
        id: bookingId,
        eventId: item.id,
        userId: attendee.uid,
        regId,
        status: 'confirmed',
        checkedIn: rand() < 0.3,
        seatNumber: '',
        qrCode: `QR-${bookingId}`,
        createdAt: bookedAt,
      });
      counter += 1;
    }
  }
  return { registrations, bookings };
}

function buildChatRows(meta: EventMeta[], now: Date): Row[] {
  const rows: Row[] = [];
  const attendeeIds = ATTENDEES.slice(0, 3).map((a) => a.uid);
  const createdAt = now.toISOString();
  for (let i = 0; i < 10 && i < meta.length; i++) {
    const item = meta[i];
    rows.push({
      id: `chat-${i + 1}`,
      eventId: item.id,
      memberIds: [item.ownerId, ...attendeeIds],
      organizerId: item.ownerId,
      attendeeIds,
      type: 'group',
      createdBy: item.ownerId,
      readOnly: false,
      lastReadAt: {},
      mutedBy: [],
      lastMessage: '',
      lastMessageAt: createdAt,
      unreadCounts: {},
      isPinned: false,
      isMuted: false,
      isBroadcast: false,
      createdAt,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Seeded conversations: messages + temporary statuses (non-destructive)
// ---------------------------------------------------------------------------

const SEED_MESSAGES_FLAG = 'seed:messages:v1';
const SEED_STATUSES_FLAG = 'seed:statuses:v1';

interface SeedAttachmentSpec {
  name: string;
  url: string;
  kind: 'image' | 'video' | 'document';
  mime: string;
  size: number;
}

interface SeedMessageSpec {
  chatId: string;
  senderId: string;
  text: string;
  minutesAgo: number;
  attachments?: SeedAttachmentSpec[];
  /** Members who have NOT read this message yet (still delivered). */
  unreadFor?: string[];
  replyToMessageId?: string;
  replyToPreview?: string;
}

const SEED_MESSAGES: SeedMessageSpec[] = [
  // chat-1 — flagship conversation with rich media + documents
  {
    chatId: 'chat-1',
    senderId: 'org-1',
    text: 'Welcome to the Accra Music Festival chat! Doors open at 4 PM — bring your ticket QR code.',
    minutesAgo: 900,
  },
  {
    chatId: 'chat-1',
    senderId: 'att-2',
    text: 'Stage timeline for Saturday:\n• 4:00 PM — Gates open\n• 5:30 PM — First DJ set\n• 7:00 PM — Live band\n• 9:00 PM — Headliner',
    minutesAgo: 820,
  },
  {
    chatId: 'chat-1',
    senderId: 'att-1',
    text: 'Here is the site brief and the vendor schedule for the main stage.',
    minutesAgo: 600,
    attachments: [
      {
        name: 'highlife-night-brief.pdf',
        url: '/seed/docs/highlife-night-brief.pdf',
        kind: 'document',
        mime: 'application/pdf',
        size: 1030,
      },
      {
        name: 'highlife-night-schedule.csv',
        url: '/seed/docs/highlife-night-schedule.csv',
        kind: 'document',
        mime: 'text/csv',
        size: 232,
      },
    ],
  },
  {
    chatId: 'chat-1',
    senderId: 'att-3',
    text: 'Two shots from last year — the crowd energy was unreal.',
    minutesAgo: 520,
    attachments: [
      {
        name: 'main-stage-crowd.webp',
        url: '/seed/images/social-party-group.webp',
        kind: 'image',
        mime: 'image/webp',
        size: 180000,
      },
      {
        name: 'live-rap-set.webp',
        url: '/seed/images/social-live-rap.webp',
        kind: 'image',
        mime: 'image/webp',
        size: 175000,
      },
    ],
  },
  {
    chatId: 'chat-1',
    senderId: 'att-2',
    text: 'Short teaser clip for the main stage.',
    minutesAgo: 430,
    attachments: [
      {
        name: 'concert-stage-teaser.mp4',
        url: '/seed/videos/social-concert-stage.mp4',
        kind: 'video',
        mime: 'video/mp4',
        size: 3_800_000,
      },
    ],
  },
  {
    chatId: 'chat-1',
    senderId: 'att-1',
    text: 'Can we add a water refill point near the main gate?',
    minutesAgo: 260,
    unreadFor: ['att-3'],
  },
  {
    chatId: 'chat-1',
    senderId: 'org-1',
    text: 'Good idea. I will add it to the site map and confirm with security.',
    minutesAgo: 120,
    replyToMessageId: 'seed-msg-6',
    replyToPreview: 'Can we add a water refill point near the main gate?',
  },
  {
    chatId: 'chat-1',
    senderId: 'att-2',
    text: 'Volunteer check-in is at 2 PM. Please share the sign-up sheet with the crew.',
    minutesAgo: 35,
    unreadFor: ['att-1'],
  },
  {
    chatId: 'chat-1',
    senderId: 'att-3',
    text: 'Yes — I will mark the refill point on the map. Also bringing extra wristbands.',
    minutesAgo: 12,
    unreadFor: ['att-1', 'att-2'],
  },
  // chat-2
  {
    chatId: 'chat-2',
    senderId: 'att-2',
    text: 'The florist confirmed the centerpieces for Saturday. They are going with white orchids and kente ribbon.',
    minutesAgo: 310,
  },
  {
    chatId: 'chat-2',
    senderId: 'org-1',
    text: 'Beautiful. I will share the seating plan once the final list is in.',
    minutesAgo: 290,
  },
  {
    chatId: 'chat-2',
    senderId: 'att-3',
    text: 'Please send the final headcount to the caterer by Thursday noon.',
    minutesAgo: 45,
    unreadFor: ['att-1'],
  },
  // chat-3 … chat-10 (two messages each, all read)
  {
    chatId: 'chat-3',
    senderId: 'org-1',
    text: 'The naming ceremony rehearsal is moved to 5 PM. Please arrive 15 minutes early.',
    minutesAgo: 1440,
  },
  {
    chatId: 'chat-3',
    senderId: 'att-2',
    text: 'Noted — I will let the family know.',
    minutesAgo: 1400,
  },
  {
    chatId: 'chat-4',
    senderId: 'org-1',
    text: 'Sound check for Highlife Night Live starts at 4:30 PM sharp.',
    minutesAgo: 1500,
  },
  {
    chatId: 'chat-4',
    senderId: 'att-3',
    text: 'The band will be there. We are bringing a longer encore set.',
    minutesAgo: 1460,
  },
  {
    chatId: 'chat-5',
    senderId: 'org-1',
    text: 'Fun fair volunteers, we need two more people at the face-painting tent.',
    minutesAgo: 1600,
  },
  {
    chatId: 'chat-5',
    senderId: 'att-1',
    text: 'Count me in for the first shift!',
    minutesAgo: 1560,
  },
  {
    chatId: 'chat-6',
    senderId: 'org-1',
    text: 'Engagement dinner menu tasting is confirmed for Friday evening.',
    minutesAgo: 1700,
  },
  {
    chatId: 'chat-6',
    senderId: 'att-2',
    text: 'Perf. Let us meet at the venue entrance at 6:45.',
    minutesAgo: 1660,
  },
  {
    chatId: 'chat-7',
    senderId: 'org-1',
    text: 'Independence Day Celebration planning starts next week.',
    minutesAgo: 1800,
  },
  {
    chatId: 'chat-7',
    senderId: 'att-3',
    text: 'Happy to help with the stage layout again this year.',
    minutesAgo: 1760,
  },
  {
    chatId: 'chat-8',
    senderId: 'org-1',
    text: 'Jazz & Wine Evening tickets are selling fast — the early-bird tier is almost gone.',
    minutesAgo: 1900,
  },
  {
    chatId: 'chat-8',
    senderId: 'att-1',
    text: 'Just booked my table. Can not wait.',
    minutesAgo: 1850,
  },
  {
    chatId: 'chat-9',
    senderId: 'org-1',
    text: 'Outdooring decor samples have arrived. Photos coming shortly.',
    minutesAgo: 2000,
  },
  {
    chatId: 'chat-9',
    senderId: 'att-2',
    text: 'Thank you! The family will be thrilled.',
    minutesAgo: 1960,
  },
  {
    chatId: 'chat-10',
    senderId: 'org-1',
    text: 'New Year Beach Party vendor applications close at the end of the month.',
    minutesAgo: 2100,
  },
  {
    chatId: 'chat-10',
    senderId: 'att-3',
    text: 'Sharing this with the food vendors in Tema.',
    minutesAgo: 2050,
  },
];

const asStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

function membersOfSeedChat(row: Row): string[] {
  const members = new Set<string>(asStringList(row.memberIds));
  for (const extra of asStringList(row.attendeeIds)) members.add(extra);
  if (typeof row.organizerId === 'string' && row.organizerId) members.add(row.organizerId);
  return [...members];
}

function previewOfSeedMessage(text: string, attachments: SeedAttachmentSpec[]): string {
  const trimmed = text.trim();
  if (trimmed.length > 0) return trimmed;
  if (attachments.length === 0) return '';
  if (attachments.length === 1) {
    const first = attachments[0];
    if (first.kind === 'image') return 'Photo';
    if (first.kind === 'video') return 'Video';
    return first.name || 'Document';
  }
  return `${attachments.length} attachments`;
}

/**
 * Build seeded message rows against existing chat rows (only seeded event
 * chats `chat-1`..`chat-10` that are present). Also returns per-chat preview
 * updates so the chat list has honest last-message metadata.
 */
function buildSeedMessageRows(
  chatRows: Row[],
  now: Date,
): { messages: Row[]; chatUpdates: Map<string, { lastMessage: string; lastMessageAt: string }> } {
  const rowByChatId = new Map<string, Row>();
  for (const row of chatRows) rowByChatId.set(String(row.id ?? ''), row);
  const messages: Row[] = [];
  const chatUpdates = new Map<string, { lastMessage: string; lastMessageAt: string }>();
  const unreadByChat = new Map<string, Map<string, number>>();
  SEED_MESSAGES.forEach((spec, index) => {
    const chatRow = rowByChatId.get(spec.chatId);
    if (!chatRow) return;
    const members = membersOfSeedChat(chatRow);
    if (!members.includes(spec.senderId)) return;
    const recipients = members.filter((member) => member !== spec.senderId);
    const unreadFor = new Set(spec.unreadFor ?? []);
    const readBy = recipients.filter((member) => !unreadFor.has(member));
    const deliveredBy = [...recipients];
    const messageId = `seed-msg-${index + 1}`;
    const timestamp = new Date(now.getTime() - spec.minutesAgo * 60_000);
    const attachments = (spec.attachments ?? []).map((attachment, position) => ({
      id: `${messageId}-att-${position + 1}`,
      ...attachment,
    }));
    messages.push({
      id: messageId,
      chatId: spec.chatId,
      senderId: spec.senderId,
      text: spec.text,
      timestamp: timestamp.toISOString(),
      status: 'sent',
      clientId: `${messageId}-client`,
      attachments,
      replyToMessageId: spec.replyToMessageId ?? null,
      replyToPreview: spec.replyToPreview ?? null,
      forwardedFromName: null,
      editedAt: null,
      deletedAt: null,
      pinned: false,
      deliveredBy,
      readBy,
    });
    chatUpdates.set(spec.chatId, {
      lastMessage: previewOfSeedMessage(spec.text, spec.attachments ?? []),
      lastMessageAt: timestamp.toISOString(),
    });
    const counts = unreadByChat.get(spec.chatId) ?? new Map<string, number>();
    for (const member of unreadFor) {
      if (member === spec.senderId || !members.includes(member)) continue;
      counts.set(member, (counts.get(member) ?? 0) + 1);
    }
    unreadByChat.set(spec.chatId, counts);
  });
  // Apply latest timestamps + unread counts to the chat rows in place.
  for (const [chatId, counts] of unreadByChat) {
    const chatRow = rowByChatId.get(chatId);
    if (!chatRow) continue;
    chatRow.unreadCounts = Object.fromEntries(counts);
  }
  for (const [chatId, update] of chatUpdates) {
    const chatRow = rowByChatId.get(chatId);
    if (!chatRow) continue;
    chatRow.lastMessage = update.lastMessage;
    chatRow.lastMessageAt = update.lastMessageAt;
  }
  return { messages, chatUpdates };
}

interface SeedStatusSpec {
  id: string;
  authorId: string;
  text: string;
  visibility: 'public' | 'followers' | 'contacts';
  hoursAgo: number;
  media?: {
    url: string;
    kind: 'image' | 'video';
    mime: string;
    name: string;
    size: number;
  };
  viewedBy?: string[];
  /** Override lifetime (hours) for seeded expired examples. */
  ttlHours?: number;
}

const SEED_STATUSES: SeedStatusSpec[] = [
  {
    id: 'status-seed-1',
    authorId: 'att-1',
    text: 'Soundcheck done for tonight 🎤',
    visibility: 'public',
    hoursAgo: 2,
    media: {
      url: '/seed/images/social-live-rap.webp',
      kind: 'image',
      mime: 'image/webp',
      name: 'soundcheck.webp',
      size: 175000,
    },
    viewedBy: ['att-2', 'att-3'],
  },
  {
    id: 'status-seed-2',
    authorId: 'att-2',
    text: 'Sunset over Labadi 🌅',
    visibility: 'public',
    hoursAgo: 3,
    media: {
      url: '/seed/images/social-party-group.webp',
      kind: 'image',
      mime: 'image/webp',
      name: 'labadi-sunset.webp',
      size: 180000,
    },
  },
  {
    id: 'status-seed-3',
    authorId: 'att-2',
    text: 'Crowd energy from last night',
    visibility: 'public',
    hoursAgo: 1,
    media: {
      url: '/seed/videos/social-festival-crowd.mp4',
      kind: 'video',
      mime: 'video/mp4',
      name: 'festival-crowd.mp4',
      size: 3_500_000,
    },
    viewedBy: ['att-1'],
  },
  {
    id: 'status-seed-4',
    authorId: 'org-1',
    text: 'Setting up the stage for Highlife Night — 2 days to go!',
    visibility: 'contacts',
    hoursAgo: 5,
    media: {
      url: '/seed/images/social-mic-night.webp',
      kind: 'image',
      mime: 'image/webp',
      name: 'mic-night.webp',
      size: 170000,
    },
  },
  {
    id: 'status-seed-5',
    authorId: 'att-4',
    text: 'Brunch at Osu this Sunday ☕',
    visibility: 'public',
    hoursAgo: 4,
  },
  {
    id: 'status-seed-6',
    authorId: 'att-2',
    text: 'Yesterday teaser — already expired',
    visibility: 'public',
    hoursAgo: 30,
    ttlHours: 24,
  },
  {
    id: 'status-seed-7',
    authorId: 'att-3',
    text: 'Followers-only backstage peek',
    visibility: 'followers',
    hoursAgo: 2,
    media: {
      url: '/seed/images/social-party-group.webp',
      kind: 'image',
      mime: 'image/webp',
      name: 'backstage.webp',
      size: 180000,
    },
  },
];

function buildStatusRows(now: Date): Row[] {
  return SEED_STATUSES.map((spec) => {
    const createdAt = new Date(now.getTime() - spec.hoursAgo * HOUR_MS);
    const ttlMs = (spec.ttlHours ?? 24) * HOUR_MS;
    const expiresAt = new Date(createdAt.getTime() + ttlMs);
    return {
      id: spec.id,
      authorId: spec.authorId,
      text: spec.text,
      mediaUrl: spec.media?.url ?? '',
      mediaKind: spec.media?.kind ?? '',
      mediaMime: spec.media?.mime ?? '',
      mediaName: spec.media?.name ?? '',
      mediaSize: spec.media?.size ?? 0,
      visibility: spec.visibility,
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      viewedBy: spec.viewedBy ?? [],
    };
  });
}

/**
 * Non-destructive top-up for installs that already seeded v9 before messaging
 * and statuses existed. Runs at most once per dataset (guarded by session
 * flags) and only fills tables that are still empty.
 */
async function seedMessagingAdditions(): Promise<void> {
  const statusFlag = await db.session.get(SEED_STATUSES_FLAG);
  if (!statusFlag) {
    await db.transaction('rw', [db.statuses, db.session], async () => {
      if ((await db.statuses.count()) === 0) {
        await db.statuses.bulkPut(buildStatusRows(new Date()).map(withAssetBase));
      }
      await db.session.put({ key: SEED_STATUSES_FLAG, value: true });
    });
  }
  const messageFlag = await db.session.get(SEED_MESSAGES_FLAG);
  if (!messageFlag) {
    await db.transaction('rw', [db.chats, db.messages, db.session], async () => {
      if ((await db.messages.count()) === 0) {
        const chats = (await db.chats.toArray()).filter((row) =>
          /^chat-(?:[1-9]|10)$/.test(String(row.id ?? '')),
        );
        if (chats.length > 0) {
          const { messages } = buildSeedMessageRows(chats, new Date());
          if (messages.length > 0) {
            await db.messages.bulkPut(messages.map(withAssetBase));
            for (const row of chats) {
              await db.chats.put(row);
            }
          }
        }
      }
      await db.session.put({ key: SEED_MESSAGES_FLAG, value: true });
    });
  }
}

function buildNotificationRows(meta: EventMeta[], now: Date): Row[] {
  const targets: Array<Row & { title: string; body: string; type: string }> = [
    {
      title: 'Booking Confirmed',
      body: `Your booking for "${meta[0].spec.title}" is confirmed.`,
      type: 'booking_confirmed',
      targetType: 'booking',
      targetId: 'bk-1',
      bookingId: 'bk-1',
      eventId: meta[0].id,
    },
    {
      title: 'New Follower',
      body: 'Esi Mensah started following you.',
      type: 'new_follower',
      actorId: 'att-2',
      targetType: 'user',
      targetId: 'att-2',
    },
    {
      title: 'Event Update',
      body: `Kwame Asante posted an update on "${meta[3].spec.title}".`,
      type: 'event_update',
      actorId: 'org-1',
      targetType: 'event',
      targetId: meta[3].id,
      eventId: meta[3].id,
    },
    {
      title: 'Event Reminder',
      body: '"Garden Party & Networking Mixer" is happening in 5 days!',
      type: 'event_reminder',
      targetType: 'event',
      targetId: meta[14].id,
      eventId: meta[14].id,
    },
    {
      title: 'Waitlist Spot Available',
      body: 'A spot opened up for "Afrobeats Night with Sarkodie"!',
      type: 'waitlist_spot',
      targetType: 'event',
      targetId: meta[39].id,
      eventId: meta[39].id,
    },
  ];
  return targets.map((item, index) => ({
    id: `notif-${index + 1}`,
    uid: 'att-1',
    userId: 'att-1',
    title: item.title,
    body: item.body,
    type: item.type,
    targetType: item.targetType ?? null,
    targetId: item.targetId,
    referenceId: item.referenceId ?? item.targetId,
    actorId: item.actorId ?? null,
    postId: item.postId ?? null,
    commentId: item.commentId ?? null,
    eventId: item.eventId ?? null,
    bookingId: item.bookingId ?? null,
    ticketId: item.ticketId ?? null,
    conversationId: item.conversationId ?? null,
    read: index > 1,
    createdAt: new Date(now.getTime() - index * HOUR_MS).toISOString(),
  }));
}

// ---------------------------------------------------------------------------
// Feed posts â€” organizer event updates + attendee chatter for the Home feed
// ---------------------------------------------------------------------------

interface SeedComment {
  authorId: string;
  text: string;
}

/** An embedded comment row exactly as `Post.toMap()` serialises it. */
interface SeededComment {
  id: string;
  authorId: string;
  text: string;
  createdAt: string;
}

interface SeedPost {
  authorId: string;
  /** Index into the seeded `meta` array â€” keeps post â†’ event links honest. */
  eventIndex?: number;
  text: string;
  hoursAgo: number;
  mediaUrl?: string;
  isVideo?: boolean;
  likeIds?: string[];
  comments?: SeedComment[];
}

/** 35 posts: 16 organizer updates tied to seeded events, 19 attendee posts. */
const FEED_POSTS: SeedPost[] = [
  {
    authorId: 'org-1',
    eventIndex: 0,
    text: 'Stage build is 70 percent done at Black Star Square for Accra Music Festival 2026. Gates open 4pm sharp. See you there.',
    hoursAgo: 3,
    mediaUrl: '/seed/videos/social-party-night.mp4',
    isVideo: true,
    likeIds: ['att-1', 'att-2'],
    comments: [
      { authorId: 'att-1', text: 'Counting down the days. See you there!' },
      { authorId: 'att-3', text: 'Front row or nothing. Congratulations to the team.' },
    ],
  },
  {
    authorId: 'org-1',
    eventIndex: 3,
    text: 'Rehearsal with the band went well tonight. Highlife Night Live at the National Theatre this Saturday. Tickets are available at the gate and on EventHub.',
    hoursAgo: 26,
    mediaUrl: '/seed/images/social-party-group.webp',
  },
  {
    authorId: 'org-1',
    eventIndex: 1,
    text: 'Final florals delivered for Kwame and Abena. What a beautiful setup at La Palm Royal. Wishing the couple a lifetime of happiness.',
    hoursAgo: 49,
    mediaUrl: '/seed/images/wedding-couple-lakeside.webp',
    likeIds: ['att-4', 'att-6', 'att-9'],
    comments: [
      { authorId: 'att-4', text: 'Congratulations to the couple!' },
      { authorId: 'att-9', text: 'This is gorgeous work. Well done.' },
      { authorId: 'att-2', text: 'See you at the wedding.' },
    ],
  },
  {
    authorId: 'org-2',
    eventIndex: 10,
    text: 'Decorator slots for 2026 are filling fast. Come see the Wedding Decor Showcase at Kempinski and let us plan your special day.',
    hoursAgo: 8,
    mediaUrl: '/seed/images/wedding-couple-lakeside.webp',
  },
  {
    authorId: 'org-2',
    eventIndex: 14,
    text: 'Menu tasting done for the Garden Party and Networking mixer at Labadi Beach Hotel. Five days to go and everything is set.',
    hoursAgo: 31,
    mediaUrl: '/seed/images/social-party-group.webp',
    likeIds: ['att-2'],
  },
  {
    authorId: 'org-3',
    eventIndex: 20,
    text: 'Speaker lineup confirmed for Ghana Tech Summit 2026. Early bird pricing closes on Friday, so register before the tier moves.',
    hoursAgo: 6,
    mediaUrl: '/seed/images/corporate-conference-audience.webp',
    likeIds: ['att-10', 'att-2'],
    comments: [
      { authorId: 'att-10', text: 'This lineup is serious. See you there.' },
      { authorId: 'att-2', text: 'Registering today. Congratulations on the programme.' },
    ],
  },
  {
    authorId: 'org-3',
    eventIndex: 23,
    text: 'Eight startups shortlisted for Startup Pitch Night. Winners take a booth at the Tech Summit. Seats are free but limited.',
    hoursAgo: 55,
  },
  {
    authorId: 'org-5',
    eventIndex: 40,
    text: 'One week to Afrobeats Night with Sarkodie at the Grand Arena. The production test went perfectly. This one will shake.',
    hoursAgo: 12,
    mediaUrl: '/seed/videos/corporate-gala-toast.mp4',
    isVideo: true,
    likeIds: ['att-1', 'att-3', 'att-5'],
    comments: [
      { authorId: 'att-3', text: 'Tickets secured. Who else is going?' },
      { authorId: 'att-5', text: 'Accra is not ready for this one.' },
      { authorId: 'att-1', text: 'Congratulations on putting this together.' },
    ],
  },
  {
    authorId: 'org-8',
    eventIndex: 70,
    text: 'Vendor map is out for Taste of Ghana Food Festival, with 40 vendors from every region. Jollof, waakye, kelewele and more.',
    hoursAgo: 20,
    mediaUrl: '/seed/images/social-party-group.webp',
    likeIds: ['att-6'],
    comments: [
      { authorId: 'att-6', text: 'I am coming hungry. See you there!' },
      { authorId: 'att-3', text: 'The jollof war alone is worth the ticket.' },
    ],
  },
  {
    authorId: 'org-9',
    eventIndex: 80,
    text: 'Choir rehearsals start this weekend at the National Theatre ahead of Gospel Night of Worship. Come and be part of it.',
    hoursAgo: 72,
  },
  {
    authorId: 'org-10',
    eventIndex: 90,
    text: 'New pieces hung at Gallery 1957 this morning for the Contemporary Art Exhibition. Entry is free all week, so walk in any time.',
    hoursAgo: 44,
    mediaUrl: '/seed/images/social-birthday-party.webp',
  },
  {
    authorId: 'att-1',
    text: 'Just booked two tickets for Afrobeats Night with Sarkodie. Who else is going?',
    hoursAgo: 5,
    likeIds: ['att-3'],
    comments: [
      { authorId: 'att-3', text: 'Me! See you there.' },
      { authorId: 'att-5', text: 'Save me a spot in the queue.' },
      { authorId: 'att-4', text: 'Congratulations on the quick booking.' },
    ],
  },
  {
    authorId: 'att-2',
    text: 'Accra Music Festival last year was unmatched. This year looks even better. The video from the site visit says it all.',
    hoursAgo: 15,
    mediaUrl: '/seed/videos/social-party-night.mp4',
    isVideo: true,
    likeIds: ['att-1', 'att-7'],
    comments: [
      { authorId: 'att-1', text: 'We should go as a group this time.' },
      { authorId: 'att-7', text: 'The stage looks massive.' },
    ],
  },
  {
    authorId: 'att-3',
    text: 'Congratulations to Kojo and Ama on their wedding yesterday. Beautiful ceremony, beautiful people.',
    hoursAgo: 38,
    mediaUrl: '/seed/images/wedding-couple-lakeside.webp',
    likeIds: ['att-1', 'att-2', 'att-4', 'att-9'],
    comments: [
      { authorId: 'att-4', text: 'Congratulations to them!' },
      { authorId: 'att-9', text: 'God bless their union.' },
      { authorId: 'att-6', text: 'The photos are stunning.' },
      { authorId: 'att-2', text: 'See you at the next one.' },
    ],
  },
  {
    authorId: 'att-4',
    text: 'Any recommendations for a good brunch spot in East Legon this weekend?',
    hoursAgo: 9,
    comments: [
      { authorId: 'att-6', text: 'Try the place near the arcade. The pancakes are worth it.' },
      { authorId: 'att-2', text: 'MÃ¶venpick does a lovely Sunday brunch.' },
      { authorId: 'att-3', text: 'Following this thread.' },
    ],
  },
  {
    authorId: 'att-5',
    text: 'Trained at the park this morning for the Accra Marathon. Ten kilometres done before the heat came down.',
    hoursAgo: 22,
    comments: [
      { authorId: 'att-7', text: 'Strong pace. See you at the start line.' },
      { authorId: 'att-1', text: 'Congratulations on the discipline.' },
    ],
  },
  {
    authorId: 'att-6',
    text: 'Street Food Saturday was a dream. Kelewele and grilled tilapia, enough said.',
    hoursAgo: 29,
    mediaUrl: '/seed/videos/social-party-night.mp4',
    isVideo: true,
    likeIds: ['att-3', 'att-4'],
    comments: [
      { authorId: 'att-3', text: 'You always find the best spots.' },
      { authorId: 'att-4', text: 'Take me along next time.' },
      { authorId: 'att-9', text: 'Now I am hungry.' },
      { authorId: 'att-1', text: 'The tilapia looks fresh.' },
      { authorId: 'att-2', text: 'Adding this to my list.' },
    ],
  },
  {
    authorId: 'att-7',
    text: 'Charity football match on Saturday at Ohene Djan Stadium. Come support a good cause.',
    hoursAgo: 47,
  },
  {
    authorId: 'att-8',
    text: 'The photography workshop at Osu was worth every cedi. My gallery game is improving already.',
    hoursAgo: 61,
    mediaUrl: '/seed/images/corporate-conference-audience.webp',
    likeIds: ['att-9'],
  },
  {
    authorId: 'att-9',
    text: 'School transfer forms are in. Now to plan the community fun fair with the parents association.',
    hoursAgo: 84,
  },
  {
    authorId: 'att-10',
    text: 'Pitch night last week was inspiring. Ghana startup scene is growing fast and I am here for it.',
    hoursAgo: 100,
    likeIds: ['att-1', 'att-5', 'att-7'],
  },
  {
    authorId: 'att-1',
    text: 'See you all at Highlife Night Live. Front row tickets secured.',
    hoursAgo: 110,
    mediaUrl: '/seed/videos/corporate-gala-toast.mp4',
    isVideo: true,
    likeIds: ['att-3'],
  },
  {
    authorId: 'att-2',
    text: 'Attended the Celebration of Life for Nana A. Somber but beautiful. Rest well, Nana.',
    hoursAgo: 126,
    mediaUrl: '/seed/images/funeral-candles.webp',
    likeIds: ['att-4', 'att-9'],
    comments: [
      { authorId: 'att-4', text: 'May his soul rest in peace.' },
      { authorId: 'att-9', text: 'Sending love to the family.' },
      { authorId: 'att-3', text: 'A good send-off indeed.' },
    ],
  },
  {
    authorId: 'att-3',
    text: 'Who is heading to Taste of Ghana Food Festival? Table for four. Join us.',
    hoursAgo: 140,
  },
  {
    authorId: 'att-6',
    text: 'Brunch at the hotel was pure bliss. Accra knows how to do weekends properly.',
    hoursAgo: 152,
    mediaUrl: '/seed/images/social-party-group.webp',
    likeIds: ['att-4'],
  },
  {
    authorId: 'att-4',
    text: 'Saved my spot for the Jollof Rice War Competition. May the best cook win.',
    hoursAgo: 168,
    likeIds: ['att-3', 'att-6'],
  },
  {
    authorId: 'org-2',
    eventIndex: 15,
    text: "Full decor walkthrough for Naa and Tetteh's traditional wedding is up, featuring draping, florals and the head table. Book your 2026 date before the calendar fills.",
    hoursAgo: 7,
    mediaUrl: '/seed/videos/wedding-couple-outdoor.mp4',
    isVideo: true,
    likeIds: ['att-4', 'att-12'],
    comments: [
      { authorId: 'att-12', text: 'The draping is everything. Saving this for my own wedding.' },
      { authorId: 'att-4', text: 'Beautiful work as always.' },
    ],
  },
  {
    authorId: 'org-3',
    eventIndex: 21,
    text: 'Venue tour for Ghana Tech Summit 2026: main hall, breakout rooms and the demo floor. Early bird closes Friday.',
    hoursAgo: 11,
    mediaUrl: '/seed/videos/corporate-team-party.mp4',
    isVideo: true,
    likeIds: ['att-10', 'att-2', 'att-13'],
    comments: [
      { authorId: 'att-10', text: 'The demo floor looks massive this year.' },
      { authorId: 'att-13', text: 'Shoot me the press pass details please.' },
    ],
  },
  {
    authorId: 'org-6',
    eventIndex: 53,
    text: 'Bouncy castles delivered and tested for the Kids Birthday Bash. Face painters arrive at 9am sharp.',
    hoursAgo: 24,
    mediaUrl: '/seed/images/social-party-group.webp',
    likeIds: ['att-9'],
  },
  {
    authorId: 'org-7',
    eventIndex: 62,
    text: 'Route map for the Accra Marathon is out: 5km, 10km and 21km options. Water stations every 3km.',
    hoursAgo: 33,
    mediaUrl: '/seed/images/social-party-group.webp',
    likeIds: ['att-5', 'att-7'],
    comments: [
      { authorId: 'att-7', text: 'Registered for the 21km. Let us go!' },
      { authorId: 'att-5', text: 'See you at the start line.' },
    ],
  },
  {
    authorId: 'org-11',
    eventIndex: 93,
    text: 'Behind the lens at Gallery 1957 this morning. New exhibition frames are hanging all week.',
    hoursAgo: 16,
    mediaUrl: '/seed/images/social-birthday-party.webp',
    likeIds: ['att-8'],
  },
  {
    authorId: 'att-11',
    text: 'Afrobeats night at the Twist was different. Accra, we need to do that again this weekend.',
    hoursAgo: 4,
    mediaUrl: '/seed/images/social-party-group.webp',
    likeIds: ['att-1', 'att-3', 'att-5'],
    comments: [
      { authorId: 'att-3', text: 'That set was proper. Count me in for next week.' },
      { authorId: 'att-1', text: 'Wish I had seen this earlier.' },
    ],
  },
  {
    authorId: 'att-12',
    text: 'Styled two bridal looks for the weekend. Which one wins: the kente or the lace?',
    hoursAgo: 19,
    mediaUrl: '/seed/images/wedding-couple-lakeside.webp',
    likeIds: ['att-4', 'att-9', 'att-1'],
    comments: [
      { authorId: 'att-4', text: 'Kente, no question.' },
      { authorId: 'att-9', text: 'The lace is stunning though!' },
    ],
  },
  {
    authorId: 'att-13',
    text: 'Cutting the highlight reel from Afrobeats Night. Four cameras, one very loud crowd.',
    hoursAgo: 42,
    mediaUrl: '/seed/videos/corporate-gala-toast.mp4',
    isVideo: true,
    likeIds: ['att-11', 'att-5'],
  },
  {
    authorId: 'att-14',
    text: 'New in Accra and looking for weekend plans: brunch, pop-ups, galleries. What is good?',
    hoursAgo: 6,
    comments: [
      { authorId: 'att-6', text: 'Welcome! Street Food Saturday is a must.' },
      { authorId: 'att-8', text: 'Gallery openings on Thursday nights are the best.' },
    ],
  },
];

/**
 * Image posts use the bundled seed stills (category-matched when the post is
 * tied to an event); video posts rotate through the bundled clips. Text-only
 * posts stay text-only.
 */
function postMedia(
  spec: SeedPost,
  ordinals: { image: number; video: number },
  category?: EventCategory,
): string {
  if (spec.isVideo === true) {
    const categoryVideos = category ? seedMediaPool(CATEGORY_SEED_VIDEOS, category) : [];
    const pool = categoryVideos.length > 0 ? categoryVideos : POST_VIDEO_MEDIA;
    if (pool.length === 0) return spec.mediaUrl ?? '';
    const url = pool[ordinals.video % pool.length] ?? '';
    ordinals.video += 1;
    return url;
  }
  if (!spec.mediaUrl) return '';
  const categoryImages = category ? seedMediaPool(CATEGORY_SEED_IMAGES, category) : [];
  const pool = categoryImages.length > 0 ? categoryImages : WALLPAPER_IMAGES;
  if (pool.length > 0) {
    const url = pool[ordinals.image % pool.length];
    ordinals.image += 1;
    return url;
  }
  return spec.mediaUrl;
}

function buildPostRows(meta: EventMeta[], now: Date): Row[] {
  const ordinals = { image: 0, video: 0 };
  return FEED_POSTS.map((spec, index) => {
    const event = spec.eventIndex === undefined ? undefined : meta[spec.eventIndex];
    const postTime = new Date(now.getTime() - spec.hoursAgo * HOUR_MS);
    const comments: SeededComment[] = [];
    (spec.comments ?? []).forEach((comment, position) => {
      comments.push({
        id: `cmt-${index + 1}-${position + 1}`,
        authorId: comment.authorId,
        text: comment.text,
        createdAt: new Date(postTime.getTime() + (position + 1) * 20 * 60_000).toISOString(),
      });
    });
    const eventId = event?.id;
    const post = new Post({
      id: `post-${index + 1}`,
      authorId: spec.authorId,
      eventId,
      text: spec.text,
      mediaUrl: postMedia(spec, ordinals, event?.spec.category),
      isVideo: spec.isVideo ?? false,
      timestamp: postTime,
      likeIds: spec.likeIds ?? [],
      comments,
      commentCount: comments.length,
    });
    return { ...post.toMap(), id: `post-${index + 1}` };
  });
}


const WIPE_TABLES = [
  db.events,
  db.registrations,
  db.bookings,
  db.chats,
  db.messages,
  db.posts,
  db.notifications,
  db.follows,
  db.waitlist,
  db.refunds,
  db.reviews,
  db.promotions,
  db.discountCodes,
  db.invitedGuests,
  db.guestList,
  db.eventSchedules,
  db.statuses,
];

export async function seedIfEmpty(): Promise<void> {
  const version = await getSeedVersion();
  if (version === SEED_VERSION) {
    await seedMessagingAdditions();
    return;
  }

  const now = new Date();
  const rand = makeRandom(RANDOM_SEED);

  const userRows: Row[] = [];
  const authRows: AuthRow[] = [];
  const accounts: Array<{ person: Person; roles: Role[] }> = [
    ...ORGANIZERS.map((p) => ({ person: p, roles: USER_ROLES })),
    ...ATTENDEES.map((p) => ({ person: p, roles: USER_ROLES })),
    ...CREATORS.map((c) => ({ person: c.person, roles: USER_ROLES })),
    { person: ADMIN, roles: ADMIN_ROLES },
  ];
  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i];
    userRows.push(seedUserRow(account.person, account.roles, i, now));
    authRows.push({
      uid: account.person.uid,
      email: account.person.email,
      passwordHash: await hashPassword(SEED_PASSWORD),
    });
  }

  const { rows: eventRows, meta } = buildEventRows(now, rand);
  const { registrations, bookings } = buildBookingRows(meta, now, rand);
  const chatRows = buildChatRows(meta, now);
  const { messages: messageRows } = buildSeedMessageRows(chatRows, now);
  const statusRows = buildStatusRows(now);
  const notificationRows = buildNotificationRows(meta, now);
  const postRows = buildPostRows(meta, now);
  const followEdges = buildFollowEdges();
  applyFollowCounts(userRows, followEdges);
  const followRows = followEdges.map((edge) => ({
    id: `${edge.followerId}_${edge.followingId}`,
    followerId: edge.followerId,
    followingId: edge.followingId,
    createdAt: now.toISOString(),
  }));

  const scope = [
    db.session,
    db.auth,
    db.users,
    ...WIPE_TABLES,
  ];

  await db.transaction('rw', scope, async () => {
    for (const table of WIPE_TABLES) {
      await table.clear();
    }
    await db.users.bulkPut(userRows.map(withAssetBase));
    await db.auth.bulkPut(authRows.map(withAssetBase));
    await db.events.bulkPut(eventRows.map(withAssetBase));
    await db.registrations.bulkPut(registrations.map(withAssetBase));
    await db.bookings.bulkPut(bookings.map(withAssetBase));
    await db.chats.bulkPut(chatRows.map(withAssetBase));
    await db.messages.bulkPut(messageRows.map(withAssetBase));
    await db.statuses.bulkPut(statusRows.map(withAssetBase));
    await db.notifications.bulkPut(notificationRows.map(withAssetBase));
    await db.posts.bulkPut(postRows.map(withAssetBase));
    await db.follows.bulkPut(followRows.map(withAssetBase));
    await db.session.put({ key: SEED_MESSAGES_FLAG, value: true });
    await db.session.put({ key: SEED_STATUSES_FLAG, value: true });
    await setSeedVersion(SEED_VERSION);
  });
}

