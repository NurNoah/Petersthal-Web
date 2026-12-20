import { EventSuggestionForm } from '@/components/admin/EventSuggestionForm';
import { supabase } from '@/lib/supabaseClient';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { format, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import { Lock } from 'lucide-react';
import { DeleteEventButton } from '@/components/admin/DeleteEventButton';
import { EditEventButton } from '@/components/admin/EditEventButton';
import { todayInPetersthal } from '@/lib/event-dates';
import { getFlyerFormat, ORIENTATION_LABEL } from '@/lib/flyer/format';
import type { Event } from '@/lib/types';
import { withDemoEvents } from '@/lib/demo-events';
import { cn } from '@/lib/utils';

// Always render fresh: which events are "past" depends on today's date.
export const dynamic = 'force-dynamic';

async function getEvents(): Promise<Event[]> {
  const { data, error } = await supabase
    .from('events')
    .select('*')
    .order('date', { ascending: true })
    .order('time', { ascending: true });

  if (error) {
    console.error('Error fetching events for admin page:', error);
    return withDemoEvents([]);
  }
  return withDemoEvents(data as Event[]);
}

function EventTable({ events, past }: { events: Event[]; past?: boolean }) {
  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Titel</TableHead>
            <TableHead>Datum</TableHead>
            <TableHead className="hidden md:table-cell">Ort</TableHead>
            <TableHead className="text-right">Aktionen</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.length > 0 ? (
            events.map((event) => (
              <TableRow key={event.id} className={cn(past && 'text-muted-foreground')}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-3">
                    {event.flyer_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={event.flyer_url}
                        alt=""
                        title={`Flyer im ${ORIENTATION_LABEL[getFlyerFormat(event.flyer_url).orientation]}`}
                        className={cn(
                          'shrink-0 rounded-sm object-cover object-top shadow ring-1 ring-black/5',
                          getFlyerFormat(event.flyer_url).orientation === 'landscape' ? 'h-9 w-12 my-1.5' : 'h-12 w-9 mx-1.5',
                          past && 'grayscale opacity-70'
                        )}
                        loading="lazy"
                      />
                    ) : (
                      <span className="mx-1.5 h-12 w-9 shrink-0 rounded-sm border border-dashed" aria-hidden />
                    )}
                    <span>{event.title}</span>
                  </div>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  {format(parseISO(event.date), 'dd.MM.yyyy', { locale: de })}
                  {event.time && <span className="block text-xs text-muted-foreground">{event.time.substring(0, 5)} Uhr</span>}
                </TableCell>
                <TableCell className="hidden md:table-cell">{event.location}</TableCell>
                <TableCell className="text-right">
                  {past ? (
                    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Lock className="h-3.5 w-3.5" /> Abgeschlossen
                    </span>
                  ) : (
                    <div className="flex flex-wrap justify-end gap-2">
                      <EditEventButton event={event} />
                      <DeleteEventButton eventId={event.id} eventName={event.title} />
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={4} className="text-center">
                Keine Veranstaltungen gefunden.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

export default async function AdminPage() {
  const events = await getEvents();
  const today = todayInPetersthal();
  const upcomingEvents = events.filter((event) => event.date >= today);
  const pastEvents = events.filter((event) => event.date < today).reverse();

  return (
    <div className="container mx-auto px-4 py-12">
      <h1 className="sr-only">Admin-Bereich</h1>

      <section>
        <EventSuggestionForm />
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold font-headline mb-4">Kommende Veranstaltungen</h2>
        <EventTable events={upcomingEvents} />
      </section>

      {pastEvents.length > 0 && (
        <section className="mt-12">
          <h2 className="text-2xl font-bold font-headline">Vergangene Veranstaltungen</h2>
          <p className="mb-4 mt-1 text-sm text-muted-foreground">
            Vergangene Termine bleiben als Archiv erhalten und können nicht mehr bearbeitet oder gelöscht werden.
          </p>
          <EventTable events={pastEvents} past />
        </section>
      )}
    </div>
  );
}
