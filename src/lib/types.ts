export interface NavLink {
  href: string;
  label: string;
}

export interface Event {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  location: string;
  description: string;
  organizer_club_slug?: string; // Optional slug of the organizing club
  flyer_url?: string | null; // Public URL of the event flyer (Supabase Storage)
}

export interface Restaurant {
  id: string;
  name: string;
  description: string;
  notice?: string;
  address: string;
  imageUrl: string;
  imageHint: string;
  website?: string;
  mapEmbed?: string;
}

export interface Accommodation {
  id: string;
  name: string;
  type: string;
  description: string;
  imageUrl: string;
  imageHint: string;
  bookingUrl?: string;
  features?: string[];
  price?: string;
}

export interface Club {
  id: string;
  slug: string;
  name: string;
  description: string;
  contact: {
    name?: string;
    email?: string;
    phone?: string;
    address?: string;
    website?: string;
    instagram?: string;
  };
  imageUrl: string;
  imageHint: string;
}

export interface DailySchedule {
  days: string;
  times: string[];
  note?: string;
}

export interface BusRoute {
  line: string;
  schedules: DailySchedule[];
  note?: string;
}

export interface BusConnection {
  direction: string;
  routes: BusRoute[];
}

export interface Candidate {
  id: string;
  listennummer: number;
  vorname: string;
  nachname: string;
  geburtsjahr?: number;
  beruf: string;
  ort: string;
  portraitUrl: string;
  kurzerText: string;
  langerText: string;
  themen: string[];
  kontaktEmail?: string;
  socialLinks?: {
    facebook?: string;
    instagram?: string;
  };
}
