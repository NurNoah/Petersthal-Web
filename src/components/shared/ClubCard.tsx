import Image from 'next/image';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { buttonVariants } from '@/components/ui/button';
import { ArrowRight } from 'lucide-react';
import type { Club } from '@/lib/types';
import { cn } from '@/lib/utils';

interface ClubCardProps {
  club: Club;
}

export function ClubCard({ club }: ClubCardProps) {
  return (
    <Link
      href={`/vereine/${club.slug}`}
      className="group block h-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      aria-label={`${club.name.trim()} – mehr erfahren`}
    >
      <Card className="overflow-hidden h-full flex flex-col text-left transition-all duration-300 group-hover:shadow-lg group-hover:-translate-y-0.5">
        <div className="relative h-48 w-full overflow-hidden">
          <Image
            src={club.imageUrl}
            alt={`Bild von ${club.name}`}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 80vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
            data-ai-hint={club.imageHint}
          />
        </div>
        <CardHeader className="pb-3">
          <CardTitle className="text-xl leading-tight [overflow-wrap:anywhere]">{club.name}</CardTitle>
        </CardHeader>
        <CardContent className="flex-grow flex flex-col">
          <CardDescription className="flex-grow line-clamp-3">{club.description}</CardDescription>
          {/* Visual button only – the whole card is the link */}
          <span className={cn(buttonVariants(), 'mt-4 w-full group-hover:bg-primary/90')} aria-hidden="true">
            Mehr erfahren <ArrowRight className="ml-2 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}
