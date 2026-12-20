'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EventForm } from '@/components/admin/EventForm';

export function EventSuggestionForm() {
  return (
    <Card className="max-w-2xl mx-auto">
      <CardHeader>
        <CardTitle>Neue Veranstaltung erstellen</CardTitle>
        <CardDescription>
          Am schnellsten geht&apos;s mit dem Flyer: hochladen, automatisch ausgefüllte Felder prüfen, speichern.
          Felder mit * sind erforderlich.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EventForm mode="create" />
      </CardContent>
    </Card>
  );
}
