import Link from 'next/link';
import { format, isPast, isToday, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import { Calendar as CalendarIcon, Clock, MapPin } from 'lucide-react';
import { Card, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EventFlyerPreview, FlyerAmbient } from '@/components/events/EventFlyer';
import { clubs } from '@/lib/data';
import { getFlyerFormat } from '@/lib/flyer/format';
import type { Event } from '@/lib/types';
import { cn } from '@/lib/utils';

export function EventCard({ event, showClub = true }: { event: Event; showClub?: boolean }) {
  const eventDate = parseISO(event.date);
  const isTodayEvent = isToday(eventDate);
  const hasPassed = isPast(eventDate) && !isTodayEvent;
  const club = showClub ? clubs.find(c => c.slug === event.organizer_club_slug) : undefined;
  const hasFlyer = Boolean(event.flyer_url);
  // Querformat: banner above the text on phones, wide flyer beside it from `sm` on
  const landscape = hasFlyer && getFlyerFormat(event.flyer_url).orientation === 'landscape';

  // Format time to HH:mm
  const formattedTime = event.time ? event.time.substring(0, 5) : null;

  return (
    <Card className={cn(
      'relative overflow-hidden',
      hasPassed ? 'bg-muted/50' : '',
      isTodayEvent ? 'border-green-500 border-2 shadow-[0_0_15px_rgba(34,197,94,0.3)]' : ''
    )}>
      {hasFlyer && <FlyerAmbient src={event.flyer_url!} muted={hasPassed} />}
      <div className={cn(
        'relative grid gap-y-4 p-6',
        !hasFlyer && 'grid-cols-1',
        hasFlyer && 'gap-x-4 p-4 sm:gap-x-6 sm:p-6',
        hasFlyer && !landscape && 'grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr]',
        landscape && 'grid-cols-1 sm:grid-cols-[auto_minmax(0,1fr)] sm:grid-rows-[auto_1fr]'
      )}>
        {hasFlyer && (
          <EventFlyerPreview event={event} size="md" tilt={-2} muted={hasPassed} className="self-start justify-self-start sm:row-span-2" />
        )}
        <div className="flex min-w-0 flex-col-reverse items-start gap-3 sm:flex-row sm:justify-between sm:gap-4">
          <div className="w-full min-w-0 flex-1 sm:w-auto">
            <CardTitle className={cn('text-xl leading-tight hyphens-auto break-words sm:text-2xl', hasPassed ? 'text-muted-foreground' : '')}>
              {event.title}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 mt-3 text-sm">
              <Badge variant={isTodayEvent ? "default" : "outline"} className={cn("flex items-center gap-2", isTodayEvent ? "bg-green-600 hover:bg-green-700" : "bg-background/70")}>
                <CalendarIcon className="h-4 w-4" />
                {format(eventDate, "EEE, dd. MMMM yyyy", { locale: de })}
              </Badge>
              {formattedTime && (
                <Badge variant="outline" className="flex items-center gap-2 bg-background/70">
                  <Clock className="h-4 w-4" />
                  {formattedTime} Uhr
                </Badge>
              )}
              <Badge variant="outline" className="flex items-center gap-2 bg-background/70">
                <MapPin className="h-4 w-4" />
                {event.location}
              </Badge>
            </div>
          </div>
          {club && (
            <Badge variant={hasPassed ? "outline" : "secondary"} asChild className="shrink-0">
              <Link href={`/vereine/${club.slug}`}>{club.name}</Link>
            </Badge>
          )}
        </div>
        {event.description && (
          <p className={cn(
            'whitespace-pre-line text-sm',
            hasFlyer && !landscape && 'col-span-2 sm:col-span-1 sm:col-start-2',
            landscape && 'sm:col-start-2',
            hasPassed ? 'text-muted-foreground' : 'text-foreground'
          )}>
            {event.description}
          </p>
        )}
      </div>
    </Card>
  )
}
