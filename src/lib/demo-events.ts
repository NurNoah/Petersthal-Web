import type { Event } from '@/lib/types';

/**
 * Local preview: example events with flyers, mixed into the real events.
 * Only in `next dev` and only with NEXT_PUBLIC_DEMO_EVENTS=1 (see .env.development.local) –
 * production builds never contain them. Nothing is written to the database.
 */
export const DEMO_EVENTS_ENABLED =
  process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_DEMO_EVENTS === '1';

export const DEMO_EVENT_ID_PREFIX = 'demo-';

const DEMO_EVENTS: Event[] = [
  {
    id: 'demo-weihnachtskonzert',
    title: 'Weihnachtskonzert',
    date: '2026-12-26',
    time: '19:30:00',
    location: 'Pfarrkirche Petersthal',
    description:
      'Festliche Blasmusik, Weisen und Weihnachtslieder zum Mitsingen.\nEintritt frei, Spenden erbeten.',
    organizer_club_slug: 'musikkapelle-petersthal',
    flyer_url: '/demo/flyers/weihnachtskonzert-1240x1754.jpg',
  },
  {
    id: 'demo-christbaumversteigerung',
    title: 'Christbaumversteigerung',
    date: '2027-01-09',
    time: '20:00:00',
    location: 'Feuerwehrhaus Petersthal',
    description: 'Mit Glühwein, Barbetrieb und Tombola.',
    organizer_club_slug: 'feuerwehr-petersthal',
    flyer_url: '/demo/flyers/christbaumversteigerung-1754x1240.jpg',
  },
  {
    id: 'demo-kinderfasching',
    title: 'Kinderfasching',
    date: '2027-02-07',
    time: '14:00:00',
    location: 'Dorfstadl Petersthal',
    description: 'Kostümprämierung, Spiele und Krapfen. Eintritt frei für alle Kinder!',
    organizer_club_slug: 'kljb-petersthal',
    flyer_url: '/demo/flyers/kinderfasching-1240x1754.jpg',
  },
  {
    id: 'demo-jahreshauptversammlung',
    title: 'Jahreshauptversammlung',
    date: '2027-03-05',
    time: '19:30:00',
    location: 'Allgäuer Bergstube Petersthal',
    description: 'Rückblick, Kassenbericht und Neuwahlen. Alle Mitglieder sind herzlich eingeladen.',
    organizer_club_slug: 'tsv-petersthal',
    flyer_url: null,
  },
];

/** Adds the demo events (in demo mode only) and returns everything sorted by date and time. */
export function withDemoEvents(events: Event[], clubSlug?: string): Event[] {
  if (!DEMO_EVENTS_ENABLED) return events;
  const demo = DEMO_EVENTS.filter((event) => !clubSlug || event.organizer_club_slug === clubSlug);
  return [...demo, ...events].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '')
  );
}
