'use client';

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EventForm } from '@/components/admin/EventForm';
import type { Event } from '@/lib/types';

export function EditEventButton({ event }: { event: Event }) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Pencil className="mr-2 h-4 w-4" />
          Bearbeiten
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Veranstaltung bearbeiten</DialogTitle>
          <DialogDescription>
            Änderungen sind sofort auf der Webseite sichtbar. Beim Ersetzen des Flyers werden nur leere Felder ergänzt.
          </DialogDescription>
        </DialogHeader>
        <EventForm
          mode="edit"
          event={event}
          onSuccess={() => setOpen(false)}
          secondaryAction={
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Abbrechen
              </Button>
            </DialogClose>
          }
        />
      </DialogContent>
    </Dialog>
  );
}
