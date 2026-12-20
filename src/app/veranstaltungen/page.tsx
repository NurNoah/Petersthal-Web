'use client';

import { useState, useEffect } from 'react';
import { Calendar } from '@/components/ui/calendar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Event } from '@/lib/types';
import { format, isPast, isFuture, isToday, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabaseClient';
import { FlyerBoard } from '@/components/events/EventFlyer';
import { EventCard } from '@/components/events/EventCard';
import { withDemoEvents } from '@/lib/demo-events';


function EventList({ eventsToShow }: { eventsToShow: Event[] }) {
  if (eventsToShow.length === 0) {
    return <p className="text-muted-foreground mt-4">Keine Veranstaltungen an diesem Tag.</p>;
  }

  return (
    <div className="space-y-4 mt-4">
      {eventsToShow.map((event) => <EventCard key={event.id} event={event} />)}
    </div>
  );
}

export default function VeranstaltungenPage() {
  const [date, setDate] = useState<Date | undefined>(new Date());
  const [events, setEvents] = useState<Event[]>([]);

  useEffect(() => {
    const fetchEvents = async () => {
      const { data, error } = await supabase.from('events').select('*');
      if (error) {
        console.error('Error fetching events:', error);
      } else {
        setEvents(withDemoEvents(data as Event[]));
      }
    };
    fetchEvents();
  }, []);

  const eventDates = events.map(event => parseISO(event.date).toDateString());
  const eventsByDate = events.reduce((acc, event) => {
    const dateKey = parseISO(event.date).toDateString();
    if (!acc[dateKey]) {
      acc[dateKey] = [];
    }
    acc[dateKey].push(event);
    return acc;
  }, {} as Record<string, Event[]>);

  const selectedDateString = date?.toDateString();
  const eventsForSelectedDay = selectedDateString ? eventsByDate[selectedDateString] || [] : [];

  const sortedEvents = [...events].sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime());
  const upcomingEvents = sortedEvents.filter(e => isFuture(parseISO(e.date)) || isToday(parseISO(e.date)));
  const pastEvents = sortedEvents.filter(e => isPast(parseISO(e.date)) && !isToday(parseISO(e.date))).reverse();


  return (
    <div className="container mx-auto px-4 py-12">
      <h1 className="text-3xl md:text-4xl font-bold font-headline mb-8 text-center text-balance">Veranstaltungen in Petersthal</h1>

      <Tabs defaultValue="list" className="w-full">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="list">Listenansicht</TabsTrigger>
          <TabsTrigger value="month">Monatsansicht</TabsTrigger>
        </TabsList>
        <TabsContent value="list">
          <FlyerBoard events={upcomingEvents} className="mt-6" />
          <div className="mt-6 space-y-4">
            <h2 className="text-2xl font-bold font-headline">Kommende Veranstaltungen</h2>
            {upcomingEvents.length > 0 ? (
              upcomingEvents.map((event) => <EventCard key={event.id} event={event} />)
            ) : (
              <p className="text-muted-foreground">Derzeit sind keine bevorstehenden Veranstaltungen geplant.</p>
            )}
          </div>

          {pastEvents.length > 0 && (
            <div className="mt-12">
              <Accordion type="single" collapsible>
                <AccordionItem value="past-events">
                  <AccordionTrigger className="text-xl md:text-2xl font-bold font-headline">
                    Vergangene Veranstaltungen
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="space-y-4 mt-4">
                      {pastEvents.map(event => <EventCard key={event.id} event={event} />)}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            </div>
          )}
        </TabsContent>
        <TabsContent value="month">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-6">
            <div className="md:col-span-1 flex flex-col items-center gap-4">
              <Calendar
                mode="single"
                selected={date}
                onSelect={setDate}
                className="rounded-md border"
                locale={de}
                modifiers={{
                  hasEvent: (day) => eventDates.includes(day.toDateString()),
                }}
                modifiersClassNames={{
                  hasEvent: 'has-event',
                }}
              />
              <style>{`
                .has-event:not([aria-selected="true"]) {
                  font-weight: bold;
                }
                .has-event {
                  position: relative;
                }
                .has-event::after {
                  content: '';
                  position: absolute;
                  bottom: 4px;
                  left: 50%;
                  transform: translateX(-50%);
                  width: 4px;
                  height: 4px;
                  border-radius: 50%;
                  background-color: hsl(var(--primary));
                }
                .rdp-day_selected.has-event::after {
                  background-color: hsl(var(--primary-foreground));
                }
              `}</style>
              <Button variant="outline" onClick={() => setDate(new Date())}>Heute</Button>
            </div>
            <div className="md:col-span-2">
              <h2 className="text-xl md:text-2xl font-bold font-headline">
                Veranstaltungen am {date ? format(date, "d. MMMM yyyy", { locale: de }) : 'ausgewählten Tag'}
              </h2>
              <EventList eventsToShow={eventsForSelectedDay} />
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
