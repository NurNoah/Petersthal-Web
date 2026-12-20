'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { de } from 'date-fns/locale';
import { Calendar as CalendarIcon, ChevronDown, Clock, MapPin, Maximize2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { clubs } from '@/lib/data';
import type { Event } from '@/lib/types';
import { getFlyerFormat, thumbnailRatio, type FlyerOrientation } from '@/lib/flyer/format';
import { cn } from '@/lib/utils';

type ThumbSize = 'sm' | 'md' | 'lg';

/** Querformat: above the text on phones, beside it from `sm` on; about as tall as a Hochformat flyer. */
const THUMB_SIZES: Record<FlyerOrientation, Record<ThumbSize, string>> = {
  portrait: { sm: 'w-[6.5rem] sm:w-24', md: 'w-20 sm:w-28', lg: 'w-36 sm:w-44' },
  landscape: { sm: 'w-48 sm:w-40', md: 'w-48 sm:w-52', lg: 'w-52 sm:w-64' },
};

const THUMB_IMAGE_SIZES: Record<FlyerOrientation, Record<ThumbSize, string>> = {
  portrait: { sm: '104px', md: '112px', lg: '176px' },
  landscape: { sm: '192px', md: '208px', lg: '256px' },
};

const TAPE =
  'absolute top-0 h-3.5 rounded-[1px] bg-amber-50/80 shadow-[0_1px_2px_rgba(0,0,0,0.12)] ring-1 ring-amber-900/5 backdrop-blur-[1px]';

/**
 * A flyer that looks like it was pinned to the village notice board:
 * white paper edge, tape, slightly tilted; straightens on hover.
 * Hochformat hangs on one strip of tape, Querformat on two at the corners.
 */
export function FlyerThumbnail({
  src,
  alt,
  size = 'md',
  tilt = -2,
  muted,
  onClick,
  className,
}: {
  src: string;
  alt: string;
  size?: ThumbSize;
  tilt?: number;
  muted?: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const shape = getFlyerFormat(src);
  const landscape = shape.orientation === 'landscape';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${alt} vergrößern`}
      className={cn(
        'group/flyer relative block shrink-0 cursor-zoom-in rounded-sm pt-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        className
      )}
    >
      <span
        // wide flyers tilt less, or their corners would swing far out
        style={{ '--flyer-tilt': `${landscape ? tilt * 0.4 : tilt}deg` } as React.CSSProperties}
        className={cn(
          'block rotate-[var(--flyer-tilt)] rounded-[3px] bg-white p-1 shadow-[0_10px_22px_-10px_rgba(0,0,0,0.45),0_2px_6px_-2px_rgba(0,0,0,0.2)] ring-1 ring-black/5 transition-transform duration-300 ease-out group-hover/flyer:rotate-0 motion-reduce:transition-none',
          landscape ? 'group-hover/flyer:scale-[1.02]' : 'group-hover/flyer:scale-[1.04]'
        )}
      >
        <span
          style={{ aspectRatio: thumbnailRatio(shape) }}
          className={cn('relative block overflow-hidden rounded-[2px] bg-muted', THUMB_SIZES[shape.orientation][size])}
        >
          <Image
            src={src}
            alt={alt}
            fill
            sizes={THUMB_IMAGE_SIZES[shape.orientation][size]}
            className={cn('object-cover object-top', muted && 'grayscale opacity-80')}
          />
          <span className="absolute inset-0 bg-gradient-to-tr from-black/5 via-transparent to-white/20" />
          <span className="absolute bottom-1 right-1 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover/flyer:opacity-100 group-focus-visible/flyer:opacity-100">
            <Maximize2 className="h-3 w-3" />
          </span>
        </span>
      </span>
      {landscape ? (
        <>
          <span aria-hidden className={cn(TAPE, 'left-[7%] w-12 rotate-[-9deg]')} />
          <span aria-hidden className={cn(TAPE, 'right-[7%] w-12 rotate-[8deg]')} />
        </>
      ) : (
        <span aria-hidden className={cn(TAPE, 'left-1/2 w-1/2 max-w-12 -translate-x-1/2 rotate-[-4deg]')} />
      )}
    </button>
  );
}

/**
 * Soft glow in the flyer's own colours behind the card content: from the left, or for a
 * Querformat flyer on phones (where it sits above the text) from the top.
 */
export function FlyerAmbient({ src, muted }: { src: string; muted?: boolean }) {
  const landscape = getFlyerFormat(src).orientation === 'landscape';
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute',
        landscape
          ? 'inset-x-0 top-0 h-3/4 [mask-image:linear-gradient(to_bottom,black,transparent)] sm:inset-x-auto sm:inset-y-0 sm:left-0 sm:h-auto sm:w-3/4 sm:[mask-image:linear-gradient(to_right,black,transparent)]'
          : 'inset-y-0 left-0 w-3/4 [mask-image:linear-gradient(to_right,black,transparent)]',
        muted ? 'opacity-[0.12] grayscale' : 'opacity-25'
      )}
    >
      <Image src={src} alt="" fill sizes="96px" className="scale-125 object-cover blur-2xl saturate-150" />
    </div>
  );
}

export function EventDetailsDialog({
  event,
  open,
  onOpenChange,
}: {
  event: Event;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const club = clubs.find((c) => c.slug === event.organizer_club_slug);
  const date = parseISO(event.date);
  const time = event.time ? event.time.substring(0, 5) : null;
  const flyerFormat = getFlyerFormat(event.flyer_url);
  // Querformat: flyer across the top, details below. Hochformat: flyer left, details right.
  const landscape = Boolean(event.flyer_url) && flyerFormat.orientation === 'landscape';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'max-h-[92vh] gap-0 overflow-y-auto p-0 sm:rounded-xl [&>button:last-child]:rounded-full [&>button:last-child]:bg-background/90 [&>button:last-child]:p-1.5 [&>button:last-child]:opacity-100 [&>button:last-child]:shadow',
          landscape ? 'max-w-4xl' : 'max-w-5xl md:overflow-hidden'
        )}
      >
        <div className={cn('grid', event.flyer_url && !landscape && 'md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]')}>
          {event.flyer_url && (
            <div className="relative flex items-center justify-center overflow-hidden bg-neutral-900 p-4 sm:p-6">
              <Image src={event.flyer_url} alt="" fill sizes="50vw" className="scale-110 object-cover opacity-40 blur-2xl" aria-hidden />
              <Image
                src={event.flyer_url}
                alt={`Flyer: ${event.title}`}
                width={flyerFormat.width ?? 1200}
                height={flyerFormat.height ?? 1600}
                sizes={landscape ? '(min-width: 896px) 896px, 100vw' : '(min-width: 768px) 55vw, 100vw'}
                className={cn(
                  'relative h-auto w-auto rounded-sm object-contain shadow-2xl',
                  landscape ? 'max-h-[58vh] md:max-h-[62vh]' : 'max-h-[60vh] md:max-h-[84vh]'
                )}
                priority
              />
            </div>
          )}
          <div
            className={cn(
              'flex flex-col gap-5 p-6 md:p-8',
              landscape
                ? 'md:grid md:grid-cols-[minmax(0,1fr)_17rem] md:grid-rows-[auto_1fr] md:items-start md:gap-x-10 md:gap-y-4'
                : 'md:max-h-[92vh] md:overflow-y-auto'
            )}
          >
            <div className={cn('space-y-3', !landscape && 'pr-6')}>
              {club && (
                <Link href={`/vereine/${club.slug}`} className="text-sm font-medium text-primary hover:underline">
                  {club.name.trim()}
                </Link>
              )}
              <DialogTitle className="text-2xl font-bold leading-tight md:text-3xl">{event.title}</DialogTitle>
              <DialogDescription className="sr-only">
                {format(date, 'EEEE, d. MMMM yyyy', { locale: de })}, {event.location}
              </DialogDescription>
            </div>

            <dl className={cn('space-y-3 text-sm', landscape && 'md:col-start-2 md:row-span-2 md:row-start-1 md:rounded-lg md:bg-muted/50 md:p-4')}>
              <div className="flex items-center gap-3">
                <dt className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <CalendarIcon className="h-4 w-4" />
                  <span className="sr-only">Datum</span>
                </dt>
                <dd className="font-medium">{format(date, 'EEEE, d. MMMM yyyy', { locale: de })}</dd>
              </div>
              {time && (
                <div className="flex items-center gap-3">
                  <dt className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                    <Clock className="h-4 w-4" />
                    <span className="sr-only">Uhrzeit</span>
                  </dt>
                  <dd className="font-medium">{time} Uhr</dd>
                </div>
              )}
              <div className="flex items-center gap-3">
                <dt className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <MapPin className="h-4 w-4" />
                  <span className="sr-only">Ort</span>
                </dt>
                <dd className="font-medium">{event.location}</dd>
              </div>
            </dl>

            {event.description && (
              <p className={cn('whitespace-pre-line text-sm leading-relaxed text-muted-foreground', landscape && 'md:col-start-1')}>
                {event.description}
              </p>
            )}

          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Flyer thumbnail that opens the event details with the large flyer. */
export function EventFlyerPreview({
  event,
  size = 'md',
  tilt,
  muted,
  className,
}: {
  event: Event;
  size?: ThumbSize;
  tilt?: number;
  muted?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  if (!event.flyer_url) return null;

  return (
    <>
      <FlyerThumbnail
        src={event.flyer_url}
        alt={`Flyer: ${event.title}`}
        size={size}
        tilt={tilt}
        muted={muted}
        onClick={() => setOpen(true)}
        className={className}
      />
      <EventDetailsDialog event={event} open={open} onOpenChange={setOpen} />
    </>
  );
}

const BOARD_TILTS = [-2.5, 1.8, -1.2, 2.4, -1.8, 1.2];

const BOARD_STORAGE_KEY = 'petersthal:pinnwand-open';

/** "Pinnwand": all upcoming flyers side by side, like the notice board in the village. Collapsible. */
export function FlyerBoard({ events, className }: { events: Event[]; className?: string }) {
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [isOpen, setIsOpen] = React.useState(true);

  // Remember whether the visitor folded the board away.
  React.useEffect(() => {
    if (window.localStorage.getItem(BOARD_STORAGE_KEY) === '0') setIsOpen(false);
  }, []);
  const toggle = (open: boolean) => {
    setIsOpen(open);
    window.localStorage.setItem(BOARD_STORAGE_KEY, open ? '1' : '0');
  };

  const withFlyer = events.filter((event) => event.flyer_url);
  if (withFlyer.length < 2) return null;
  const openEvent = withFlyer.find((event) => event.id === openId);

  return (
    <Collapsible open={isOpen} onOpenChange={toggle} asChild>
      <section aria-labelledby="flyer-board-title" className={cn('relative overflow-hidden rounded-2xl border bg-muted/40', className)}>
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-60 [background-image:radial-gradient(hsl(var(--foreground)/0.08)_1px,transparent_1px)] [background-size:14px_14px]"
        />
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className={cn(
              'relative flex w-full items-center justify-between gap-4 px-5 pt-5 text-left transition-[padding] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-6',
              !isOpen && 'pb-5'
            )}
          >
            <div className="min-w-0">
              <h2 id="flyer-board-title" className="text-xl font-bold font-headline md:text-2xl">
                Pinnwand
              </h2>
              <p className="text-sm text-muted-foreground">
                {isOpen ? 'Die Flyer der nächsten Veranstaltungen' : 'Aufklappen, um alle Flyer zu sehen'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {/* folded: a little fan of the flyers as a teaser */}
              <div
                aria-hidden
                className={cn(
                  'hidden items-center transition-opacity duration-300 sm:flex',
                  isOpen ? 'pointer-events-none opacity-0' : 'opacity-100'
                )}
              >
                {withFlyer.slice(0, 3).map((event, index) => (
                  <span
                    key={event.id}
                    style={{ transform: `rotate(${BOARD_TILTS[index]}deg)` }}
                    className={cn(
                      'relative block overflow-hidden rounded-[2px] bg-white shadow ring-2 ring-white',
                      getFlyerFormat(event.flyer_url).orientation === 'landscape' ? 'h-8 w-11' : 'h-11 w-8',
                      index > 0 && '-ml-3'
                    )}
                  >
                    <Image src={event.flyer_url!} alt="" fill sizes="32px" className="object-cover object-top" />
                  </span>
                ))}
              </div>
              <Badge variant="secondary">{withFlyer.length} Flyer</Badge>
              <span className="grid h-8 w-8 place-items-center rounded-full border bg-background/80 shadow-sm">
                <ChevronDown className={cn('h-4 w-4 transition-transform duration-300', isOpen && 'rotate-180')} />
                <span className="sr-only">{isOpen ? 'Pinnwand einklappen' : 'Pinnwand aufklappen'}</span>
              </span>
            </div>
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent className="relative overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex snap-x snap-mandatory items-start gap-6 overflow-x-auto px-5 pb-6 pt-5 [scrollbar-width:thin] sm:gap-8 sm:px-6">
            {withFlyer.map((event, index) => (
              <div
                key={event.id}
                className={cn(
                  'shrink-0 snap-start',
                  getFlyerFormat(event.flyer_url).orientation === 'landscape' ? 'w-52 sm:w-64' : 'w-36 sm:w-44'
                )}
              >
                <FlyerThumbnail
                  src={event.flyer_url!}
                  alt={`Flyer: ${event.title}`}
                  size="lg"
                  tilt={BOARD_TILTS[index % BOARD_TILTS.length]}
                  onClick={() => setOpenId(event.id)}
                />
                <button
                  type="button"
                  onClick={() => setOpenId(event.id)}
                  className="mt-3 block w-full text-left focus-visible:outline-none"
                >
                  <span className="block text-xs font-semibold uppercase tracking-wide text-primary">
                    {format(parseISO(event.date), 'EEE, d. MMM', { locale: de })}
                  </span>
                  <span className="line-clamp-2 text-sm font-medium leading-snug hover:underline">{event.title}</span>
                </button>
              </div>
            ))}
          </div>
        </CollapsibleContent>
        {openEvent && (
          <EventDetailsDialog event={openEvent} open onOpenChange={(open) => !open && setOpenId(null)} />
        )}
      </section>
    </Collapsible>
  );
}
