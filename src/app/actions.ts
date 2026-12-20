'use server';

import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { ADMIN_AUTH_COOKIE_NAME, verifyAdminAuthToken } from '@/lib/admin-auth';
import { FLYER_BUCKET, getFlyerPublicPrefix, isOwnFlyerUrl } from '@/lib/flyer/constants';
import { flyerSizeSuffix } from '@/lib/flyer/format';
import { isPastEventDate } from '@/lib/event-dates';
import { DEMO_EVENT_ID_PREFIX } from '@/lib/demo-events';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const DEMO_EVENT_MESSAGE =
  'Fehler: Das ist ein lokaler Beispiel-Termin. Er wird nicht in der Datenbank gespeichert.';

const MIGRATION_HINT =
  'Bitte die SQL-Migration supabase/migrations/20261220120000_event_flyers.sql im Supabase SQL-Editor ausführen.';

function getSupabaseClient() {
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error('Supabase URL or service key is not set. Please check your .env file.');
  }
  return createClient(supabaseUrl, supabaseServiceKey);
}

/** Server actions are public POST endpoints – every mutating action must check the admin session itself. */
async function requireAdmin() {
  const token = (await cookies()).get(ADMIN_AUTH_COOKIE_NAME)?.value;
  if (!(await verifyAdminAuthToken(token))) {
    throw new Error('Fehler: Nicht angemeldet. Bitte erneut im Admin-Bereich anmelden.');
  }
}

const eventSchema = z.object({
  eventName: z.string().trim().min(1, 'Eventname ist erforderlich.'),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Datum ist erforderlich.'),
  eventTime: z.string().min(1, 'Uhrzeit ist erforderlich.'),
  eventLocation: z.string().trim().min(1, 'Ort ist erforderlich.'),
  eventDescription: z.string().optional(),
  organizerClubSlug: z.string().optional(),
  flyerUrl: z
    .string()
    .optional()
    .refine((value) => !value || value.startsWith(getFlyerPublicPrefix()), 'Ungültige Flyer-URL.'),
});

export interface FormState {
  message: string;
  fields?: Record<string, string>;
  issues?: string[];
}

function toEventRow(data: z.infer<typeof eventSchema>) {
  return {
    title: data.eventName,
    date: data.eventDate,
    time: data.eventTime,
    location: data.eventLocation,
    description: data.eventDescription ?? '',
    organizer_club_slug:
      !data.organizerClubSlug || data.organizerClubSlug === 'none' ? null : data.organizerClubSlug,
  };
}

function isMissingFlyerColumn(message: string) {
  return /flyer_url/i.test(message);
}

async function removeFlyer(supabase: SupabaseClient, url: string | null | undefined) {
  if (!isOwnFlyerUrl(url)) return;
  const path = decodeURIComponent(url.slice(getFlyerPublicPrefix().length));
  const { error } = await supabase.storage.from(FLYER_BUCKET).remove([path]);
  if (error) console.error('Could not remove flyer from storage:', error.message);
}

function revalidateEventPages(clubSlugs: Array<string | null | undefined>) {
  revalidatePath('/veranstaltungen');
  revalidatePath('/admin');
  for (const slug of new Set(clubSlugs)) {
    if (slug) revalidatePath(`/vereine/${slug}`);
  }
}

function errorState(e: unknown): FormState {
  return {
    message: e instanceof Error ? e.message : 'Ein unerwarteter Serverfehler ist aufgetreten.',
    issues: [],
  };
}

export async function saveEventAction(
  prevState: FormState,
  data: FormData
): Promise<FormState> {
  try {
    await requireAdmin();
    const supabase = getSupabaseClient();
    const parsed = eventSchema.safeParse(Object.fromEntries(data));

    if (!parsed.success) {
      return {
        message: 'Ungültige Formulardaten zum Speichern.',
        issues: parsed.error.issues.map((issue) => issue.message),
      };
    }

    const row: Record<string, unknown> = toEventRow(parsed.data);
    // Only send flyer_url when there is one, so saving keeps working before the migration ran.
    if (parsed.data.flyerUrl) row.flyer_url = parsed.data.flyerUrl;

    const { error } = await supabase.from('events').insert([row]);

    if (error) {
      return {
        message: 'Fehler beim Speichern der Veranstaltung.',
        issues: [isMissingFlyerColumn(error.message) ? MIGRATION_HINT : error.message],
      };
    }

    revalidateEventPages([row.organizer_club_slug as string | null]);

    return {
      message: `Veranstaltung "${parsed.data.eventName}" erfolgreich gespeichert!`,
    };
  } catch (e: unknown) {
    return errorState(e);
  }
}

export async function updateEventAction(
  prevState: FormState,
  data: FormData
): Promise<FormState> {
  try {
    await requireAdmin();
    const supabase = getSupabaseClient();
    const eventId = String(data.get('eventId') ?? '');
    const parsed = eventSchema.safeParse(Object.fromEntries(data));

    if (!eventId) {
      return { message: 'Fehler: Veranstaltung nicht gefunden.', issues: [] };
    }
    if (eventId.startsWith(DEMO_EVENT_ID_PREFIX)) {
      return { message: DEMO_EVENT_MESSAGE, issues: [] };
    }
    if (!parsed.success) {
      return {
        message: 'Ungültige Formulardaten zum Speichern.',
        issues: parsed.error.issues.map((issue) => issue.message),
      };
    }

    const { data: existing, error: loadError } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .maybeSingle();

    if (loadError || !existing) {
      return {
        message: 'Fehler: Veranstaltung nicht gefunden.',
        issues: loadError ? [loadError.message] : [],
      };
    }

    if (isPastEventDate(existing.date)) {
      return { message: 'Fehler: Vergangene Veranstaltungen können nicht mehr bearbeitet werden.', issues: [] };
    }

    const row: Record<string, unknown> = toEventRow(parsed.data);
    const newFlyerUrl = parsed.data.flyerUrl || null;
    const hasFlyerColumn = 'flyer_url' in existing;

    if (hasFlyerColumn) {
      row.flyer_url = newFlyerUrl;
    } else if (newFlyerUrl) {
      return { message: 'Fehler: Flyer können noch nicht gespeichert werden.', issues: [MIGRATION_HINT] };
    }

    const { error } = await supabase.from('events').update(row).eq('id', eventId);

    if (error) {
      return {
        message: 'Fehler beim Aktualisieren der Veranstaltung.',
        issues: [error.message],
      };
    }

    if (hasFlyerColumn && existing.flyer_url && existing.flyer_url !== newFlyerUrl) {
      await removeFlyer(supabase, existing.flyer_url);
    }

    revalidateEventPages([existing.organizer_club_slug, row.organizer_club_slug as string | null]);

    return {
      message: `Veranstaltung "${parsed.data.eventName}" wurde aktualisiert.`,
    };
  } catch (e: unknown) {
    return errorState(e);
  }
}

const deleteSchema = z.object({
  eventId: z.string(),
});

export async function deleteEventAction(
  prevState: FormState,
  data: FormData
): Promise<FormState> {
  try {
    await requireAdmin();
    const supabase = getSupabaseClient();
    const parsed = deleteSchema.safeParse(Object.fromEntries(data));

    if (!parsed.success) {
      return {
        message: 'Ungültige Daten zum Löschen.',
        issues: parsed.error.issues.map((issue) => issue.message),
      };
    }

    if (parsed.data.eventId.startsWith(DEMO_EVENT_ID_PREFIX)) {
      return { message: DEMO_EVENT_MESSAGE, issues: [] };
    }

    const { data: existing } = await supabase
      .from('events')
      .select('*')
      .eq('id', parsed.data.eventId)
      .maybeSingle();

    if (!existing) {
      return { message: 'Fehler: Veranstaltung nicht gefunden.', issues: [] };
    }
    if (isPastEventDate(existing.date)) {
      return { message: 'Fehler: Vergangene Veranstaltungen können nicht gelöscht werden.', issues: [] };
    }

    const { error } = await supabase
      .from('events')
      .delete()
      .eq('id', parsed.data.eventId);

    if (error) {
      return {
        message: 'Fehler beim Löschen der Veranstaltung.',
        issues: [error.message],
      };
    }

    await removeFlyer(supabase, existing.flyer_url);
    revalidateEventPages([existing.organizer_club_slug]);

    return {
      message: 'Veranstaltung erfolgreich gelöscht!',
    };
  } catch (e: unknown) {
    return errorState(e);
  }
}

/** Removes a flyer that was uploaded in the form but never saved with an event. */
export async function discardFlyerUploadAction(url: string): Promise<void> {
  try {
    await requireAdmin();
    if (!isOwnFlyerUrl(url)) return;
    const supabase = getSupabaseClient();
    const { count, error } = await supabase
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('flyer_url', url);
    // Never delete a flyer that an event still uses (or when we cannot tell).
    if (error || (count ?? 0) > 0) return;
    await removeFlyer(supabase, url);
  } catch {
    // best effort cleanup
  }
}

export type FlyerUploadTicket =
  | { ok: true; path: string; token: string; publicUrl: string }
  | { ok: false; message: string };

/**
 * Issues a one-time signed upload URL for the flyer bucket. The browser uploads the
 * (already compressed) image directly to Supabase, so large files never pass through
 * the Next.js server and its request size limits.
 */
/** `size` is the pixel size of the prepared flyer; it goes into the file name (Hoch-/Querformat). */
export async function createFlyerUploadAction(size?: { width: number; height: number }): Promise<FlyerUploadTicket> {
  try {
    await requireAdmin();
    const supabase = getSupabaseClient();
    const path = `${new Date().getFullYear()}/${crypto.randomUUID()}${flyerSizeSuffix(size?.width, size?.height)}.jpg`;
    const { data, error } = await supabase.storage.from(FLYER_BUCKET).createSignedUploadUrl(path);

    if (error || !data) {
      // Supabase answers a missing bucket with "Bucket not found" or "The related resource does not exist"
      const notFound = /not found|does not exist/i.test(error?.message ?? '');
      return {
        ok: false,
        message: notFound
          ? `Der Speicher für Flyer ist noch nicht eingerichtet. ${MIGRATION_HINT}`
          : `Upload nicht möglich: ${error?.message ?? 'Unbekannter Fehler'}`,
      };
    }

    const { data: publicData } = supabase.storage.from(FLYER_BUCKET).getPublicUrl(data.path);
    return { ok: true, path: data.path, token: data.token, publicUrl: publicData.publicUrl };
  } catch (e: unknown) {
    return { ok: false, message: e instanceof Error ? e.message : 'Upload nicht möglich.' };
  }
}
