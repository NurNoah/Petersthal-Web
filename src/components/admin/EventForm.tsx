'use client';

import { useActionState, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  CheckCircle2,
  ImagePlus,
  Loader2,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  RefreshCw,
  Save,
  ScanText,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  createFlyerUploadAction,
  discardFlyerUploadAction,
  saveEventAction,
  updateEventAction,
  type FormState,
} from '@/app/actions';
import { useToast } from '@/hooks/use-toast';
import { clubs } from '@/lib/data';
import { supabase } from '@/lib/supabaseClient';
import { FLYER_BUCKET } from '@/lib/flyer/constants';
import { formatFromSize, getFlyerFormat, ORIENTATION_LABEL, thumbnailRatio, type FlyerFormat } from '@/lib/flyer/format';
import { flyerClubHints } from '@/lib/flyer/club-hints';
import { parseFlyerText, type ParsedFlyer } from '@/lib/flyer/parse';
import { prepareFlyer, readFlyerText, type FlyerProgress, type PreparedFlyer } from '@/lib/flyer/extract';
import type { Event } from '@/lib/types';
import { cn } from '@/lib/utils';

type FieldKey =
  | 'eventName'
  | 'eventDate'
  | 'eventTime'
  | 'eventLocation'
  | 'eventDescription'
  | 'organizerClubSlug';
type Values = Record<FieldKey, string>;

const EMPTY_VALUES: Values = {
  eventName: '',
  eventDate: '',
  eventTime: '',
  eventLocation: '',
  eventDescription: '',
  organizerClubSlug: '',
};

const PARSED_TO_FIELD: Array<[keyof ParsedFlyer, FieldKey]> = [
  ['title', 'eventName'],
  ['date', 'eventDate'],
  ['time', 'eventTime'],
  ['location', 'eventLocation'],
  ['description', 'eventDescription'],
  ['organizerClubSlug', 'organizerClubSlug'],
];

const FIELD_LABELS: Record<FieldKey, string> = {
  eventName: 'Name',
  eventDate: 'Datum',
  eventTime: 'Uhrzeit',
  eventLocation: 'Ort',
  eventDescription: 'Beschreibung',
  organizerClubSlug: 'Verein',
};

function valuesFromEvent(event?: Event): Values {
  if (!event) return EMPTY_VALUES;
  return {
    eventName: event.title ?? '',
    eventDate: event.date ?? '',
    eventTime: event.time ? event.time.substring(0, 5) : '',
    eventLocation: event.location ?? '',
    eventDescription: event.description ?? '',
    organizerClubSlug: event.organizer_club_slug ?? 'none',
  };
}

/** A further day of the same event (each one is saved as its own event). */
type ExtraSlot = { id: number; date: string; time: string };

/** The day after `date` (YYYY-MM-DD), or '' when `date` is empty. */
function nextDay(date: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

type UploadStatus = 'idle' | 'preparing' | 'uploading' | 'done' | 'error';
type OcrState =
  | { status: 'idle' }
  | { status: 'running'; phase: FlyerProgress['phase']; progress: number }
  | { status: 'done'; filled: FieldKey[]; found: number }
  | { status: 'error'; message: string };

function SubmitButton({ mode, disabled }: { mode: 'create' | 'edit'; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || disabled}>
      {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
      {pending ? 'Speichere...' : mode === 'edit' ? 'Änderungen speichern' : 'Veranstaltung speichern'}
    </Button>
  );
}

function FieldLabel({ htmlFor, children, auto }: { htmlFor: string; children: React.ReactNode; auto?: boolean }) {
  return (
    <div className="flex min-h-5 items-center justify-between gap-2">
      <Label htmlFor={htmlFor}>{children}</Label>
      {auto && (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary animate-in fade-in zoom-in-95">
          <Sparkles className="h-3 w-3" /> aus Flyer
        </span>
      )}
    </div>
  );
}

const autoFieldClass = 'border-primary/60 bg-primary/5 ring-1 ring-primary/20';

interface EventFormProps {
  mode?: 'create' | 'edit';
  event?: Event;
  onSuccess?: () => void;
  /** Rendered next to the submit button (e.g. a cancel button in a dialog) */
  secondaryAction?: React.ReactNode;
}

export function EventForm({ mode = 'create', event, onSuccess, secondaryAction }: EventFormProps) {
  const [state, formAction] = useActionState<FormState, FormData>(
    mode === 'edit' ? updateEventAction : saveEventAction,
    { message: '' }
  );
  const { toast } = useToast();
  const id = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [values, setValues] = useState<Values>(() => valuesFromEvent(event));
  const [autoFilled, setAutoFilled] = useState<Set<FieldKey>>(() => new Set());
  const [extraSlots, setExtraSlots] = useState<ExtraSlot[]>([]);
  const slotIdRef = useRef(0);
  const [flyerUrl, setFlyerUrl] = useState(event?.flyer_url ?? '');
  const [flyerPreview, setFlyerPreview] = useState<string | null>(event?.flyer_url ?? null);
  /** Hoch- or Querformat; null until known (older flyers carry no size in their name: read on load). */
  const [flyerFormat, setFlyerFormat] = useState<FlyerFormat | null>(() => {
    const format = getFlyerFormat(event?.flyer_url);
    return format.width ? format : null;
  });
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>(event?.flyer_url ? 'done' : 'idle');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [ocr, setOcr] = useState<OcrState>({ status: 'idle' });
  const [isDragging, setIsDragging] = useState(false);

  const valuesRef = useRef(values);
  valuesRef.current = values;
  const runIdRef = useRef(0);
  const preparedRef = useRef<PreparedFlyer | null>(null);
  /** Uploaded in this form but not saved yet – cleaned up when replaced or abandoned. */
  const unsavedUploadsRef = useRef<Set<string>>(new Set());
  const blobPreviewRef = useRef<string | null>(null);

  const setBlobPreview = (url: string | null) => {
    if (blobPreviewRef.current) URL.revokeObjectURL(blobPreviewRef.current);
    blobPreviewRef.current = url;
  };

  const discardUnsaved = useCallback((url: string | null | undefined) => {
    if (url && unsavedUploadsRef.current.has(url)) {
      unsavedUploadsRef.current.delete(url);
      void discardFlyerUploadAction(url);
    }
  }, []);

  // Abandoned form (dialog closed, page left): remove uploads that were never saved.
  useEffect(() => {
    const unsaved = unsavedUploadsRef.current;
    return () => {
      unsaved.forEach((url) => void discardFlyerUploadAction(url));
      unsaved.clear();
      if (blobPreviewRef.current) URL.revokeObjectURL(blobPreviewRef.current);
    };
  }, []);

  useEffect(() => {
    if (!state.message) return;
    if (state.issues || state.message.includes('Fehler')) {
      toast({
        title: 'Fehler',
        description: [state.message, ...(state.issues ?? [])].join(' '),
        variant: 'destructive',
      });
      return;
    }

    toast({ title: 'Erfolg', description: state.message });
    unsavedUploadsRef.current.clear(); // the flyer now belongs to the event
    if (mode === 'create') {
      runIdRef.current += 1;
      preparedRef.current = null;
      setBlobPreview(null);
      setValues(EMPTY_VALUES);
      setAutoFilled(new Set());
      setExtraSlots([]);
      setFlyerUrl('');
      setFlyerPreview(null);
      setFlyerFormat(null);
      setUploadStatus('idle');
      setUploadError(null);
      setOcr({ status: 'idle' });
    }
    onSuccess?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const setField = (key: FieldKey, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (autoFilled.has(key)) {
      setAutoFilled((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }
  };

  const applyParsed = (parsed: ParsedFlyer): { filled: FieldKey[]; found: number } => {
    const current = valuesRef.current;
    const updates: Partial<Values> = {};
    for (const [parsedKey, field] of PARSED_TO_FIELD) {
      const value = parsed[parsedKey];
      if (value && !current[field].trim()) updates[field] = value;
    }
    const filled = Object.keys(updates) as FieldKey[];
    if (filled.length > 0) {
      setValues((prev) => ({ ...prev, ...updates }));
      setAutoFilled((prev) => new Set([...prev, ...filled]));
    }
    const found = PARSED_TO_FIELD.filter(([parsedKey]) => Boolean(parsed[parsedKey])).length;
    return { filled, found };
  };

  const runOcr = async (prepared: PreparedFlyer, runId: number) => {
    setOcr({ status: 'running', phase: 'loading', progress: 0 });
    try {
      const lines = await readFlyerText(prepared, (progress) => {
        if (runId === runIdRef.current) setOcr({ status: 'running', ...progress });
      });
      if (runId !== runIdRef.current) return;
      const { filled, found } = applyParsed(parseFlyerText(lines, { clubs: flyerClubHints }));
      setOcr({ status: 'done', filled, found });
      if (filled.length > 0) {
        toast({
          title: 'Flyer ausgelesen',
          description: `${filled.map((field) => FIELD_LABELS[field]).join(', ')} automatisch eingetragen. Bitte kurz prüfen.`,
        });
      }
    } catch (error) {
      console.error('Flyer OCR failed:', error);
      if (runId === runIdRef.current) {
        setOcr({ status: 'error', message: 'Der Text des Flyers konnte nicht gelesen werden.' });
      }
    }
  };

  const uploadFlyer = async (blob: Blob, size: { width: number; height: number }, runId: number) => {
    setUploadStatus('uploading');
    try {
      const ticket = await createFlyerUploadAction(size);
      if (!ticket.ok) throw new Error(ticket.message);
      const { error } = await supabase.storage
        .from(FLYER_BUCKET)
        .uploadToSignedUrl(ticket.path, ticket.token, blob, { contentType: 'image/jpeg' });
      if (error) throw new Error(`Upload fehlgeschlagen: ${error.message}`);

      if (runId !== runIdRef.current) {
        void discardFlyerUploadAction(ticket.publicUrl); // replaced meanwhile
        return;
      }
      unsavedUploadsRef.current.add(ticket.publicUrl);
      setFlyerUrl(ticket.publicUrl);
      setUploadStatus('done');
    } catch (error) {
      if (runId !== runIdRef.current) return;
      setUploadStatus('error');
      setUploadError(error instanceof Error ? error.message : 'Upload fehlgeschlagen.');
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const runId = ++runIdRef.current;
    discardUnsaved(flyerUrl);
    setFlyerUrl('');
    setUploadError(null);
    setUploadStatus('preparing');
    setOcr({ status: 'running', phase: 'loading', progress: 0 });

    let prepared: PreparedFlyer;
    try {
      prepared = await prepareFlyer(file);
    } catch (error) {
      if (runId !== runIdRef.current) return;
      setUploadStatus('error');
      setUploadError(error instanceof Error ? error.message : 'Datei konnte nicht gelesen werden.');
      setOcr({ status: 'idle' });
      return;
    }
    if (runId !== runIdRef.current) return;

    preparedRef.current = prepared;
    const size = { width: prepared.canvas.width, height: prepared.canvas.height };
    setFlyerFormat(formatFromSize(size.width, size.height));
    setBlobPreview(prepared.previewUrl);
    setFlyerPreview(prepared.previewUrl);
    // Upload and text recognition run side by side.
    void uploadFlyer(prepared.uploadBlob, size, runId);
    void runOcr(prepared, runId);
  };

  const rereadFlyer = async () => {
    const runId = ++runIdRef.current;
    try {
      let prepared = preparedRef.current;
      if (!prepared && flyerUrl) {
        setOcr({ status: 'running', phase: 'loading', progress: 0 });
        const blob = await fetch(flyerUrl).then((response) => response.blob());
        prepared = await prepareFlyer(new File([blob], 'flyer.jpg', { type: blob.type || 'image/jpeg' }));
        setBlobPreview(prepared.previewUrl);
        preparedRef.current = prepared;
      }
      if (prepared && runId === runIdRef.current) await runOcr(prepared, runId);
    } catch {
      if (runId === runIdRef.current) setOcr({ status: 'error', message: 'Flyer konnte nicht geladen werden.' });
    }
  };

  const removeFlyer = () => {
    runIdRef.current += 1;
    discardUnsaved(flyerUrl);
    preparedRef.current = null;
    setBlobPreview(null);
    setFlyerUrl('');
    setFlyerPreview(null);
    setFlyerFormat(null);
    setUploadStatus('idle');
    setUploadError(null);
    setOcr({ status: 'idle' });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const onDrop = (dragEvent: React.DragEvent) => {
    dragEvent.preventDefault();
    setIsDragging(false);
    void handleFile(dragEvent.dataTransfer.files?.[0]);
  };

  const addSlot = () => {
    setExtraSlots((prev) => {
      const last = prev.at(-1) ?? { date: valuesRef.current.eventDate, time: valuesRef.current.eventTime };
      return [...prev, { id: ++slotIdRef.current, date: nextDay(last.date), time: last.time }];
    });
  };
  const updateSlot = (slotId: number, patch: Partial<Omit<ExtraSlot, 'id'>>) =>
    setExtraSlots((prev) => prev.map((slot) => (slot.id === slotId ? { ...slot, ...patch } : slot)));
  const removeSlot = (slotId: number) => setExtraSlots((prev) => prev.filter((slot) => slot.id !== slotId));

  const isBusy = uploadStatus === 'preparing' || uploadStatus === 'uploading';
  const fieldId = (key: FieldKey) => `${id}-${key}`;
  const inputProps = (key: FieldKey) => ({
    id: fieldId(key),
    name: key,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setField(key, e.target.value),
    className: cn(autoFilled.has(key) && autoFieldClass),
  });

  return (
    <form action={formAction} className="space-y-5">
      {mode === 'edit' && event && <input type="hidden" name="eventId" value={event.id} />}
      <input type="hidden" name="flyerUrl" value={flyerUrl} />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      {/* Flyer */}
      <div className="space-y-2">
        <Label>Flyer</Label>
        {flyerPreview ? (
          <div
            className={cn(
              'flex gap-4 rounded-lg border bg-muted/30 p-3 transition-colors',
              isDragging && 'border-primary bg-primary/5'
            )}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
          >
            <div
              style={{ aspectRatio: thumbnailRatio(flyerFormat ?? getFlyerFormat(null)) }}
              className={cn(
                'relative shrink-0 self-start overflow-hidden rounded-md bg-white shadow-md ring-1 ring-black/5 transition-[width] duration-300',
                flyerFormat?.orientation === 'landscape' ? 'w-36 sm:w-48' : 'w-24 sm:w-28'
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={flyerPreview}
                alt="Flyer-Vorschau"
                className="h-full w-full object-cover object-top"
                onLoad={(e) => {
                  const { naturalWidth, naturalHeight } = e.currentTarget;
                  if (!flyerFormat && naturalWidth && naturalHeight) setFlyerFormat(formatFromSize(naturalWidth, naturalHeight));
                }}
              />
              {ocr.status === 'running' && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  <div className="absolute inset-x-0 h-10 bg-gradient-to-b from-transparent via-primary/40 to-transparent animate-flyer-scan" />
                </div>
              )}
              {isBusy && (
                <div className="absolute inset-0 grid place-items-center bg-white/50">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              )}
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-2 text-sm">
              <FlyerUploadStatus status={uploadStatus} error={uploadError} />
              {flyerFormat && <FlyerFormatHint format={flyerFormat} />}
              <FlyerOcrStatus ocr={ocr} />
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Ersetzen
                </Button>
                {(preparedRef.current || flyerUrl) && ocr.status !== 'running' && (
                  <Button type="button" variant="outline" size="sm" onClick={() => void rereadFlyer()}>
                    <ScanText className="mr-1.5 h-3.5 w-3.5" /> Erneut auslesen
                  </Button>
                )}
                <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={removeFlyer}>
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Entfernen
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={onDrop}
            className={cn(
              'group flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-6 py-7 text-center transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              isDragging && 'border-primary bg-primary/5',
              uploadStatus === 'error' && 'border-destructive/50'
            )}
          >
            <span className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary transition-transform group-hover:scale-110">
              <ImagePlus className="h-5 w-5" />
            </span>
            <span className="font-medium">Flyer hierher ziehen oder auswählen</span>
            <span className="max-w-sm text-xs text-muted-foreground">
              JPG, PNG, WebP oder PDF. Leere Felder werden automatisch aus dem Flyer ausgefüllt. Die Texterkennung läuft direkt im Browser.
            </span>
            {uploadStatus === 'error' && uploadError && (
              <span className="text-xs font-medium text-destructive">{uploadError}</span>
            )}
          </button>
        )}
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor={fieldId('eventName')} auto={autoFilled.has('eventName')}>
          Eventname *
        </FieldLabel>
        <Input {...inputProps('eventName')} placeholder="z.B. Dorffest" required />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <FieldLabel htmlFor={fieldId('eventLocation')} auto={autoFilled.has('eventLocation')}>
            Ort *
          </FieldLabel>
          <Input {...inputProps('eventLocation')} placeholder="z.B. Dorfplatz" required />
        </div>
        <div className="space-y-2">
          <FieldLabel htmlFor={fieldId('organizerClubSlug')} auto={autoFilled.has('organizerClubSlug')}>
            Veranstalter (Verein)
          </FieldLabel>
          <Select
            name="organizerClubSlug"
            value={values.organizerClubSlug}
            onValueChange={(value) => setField('organizerClubSlug', value)}
          >
            <SelectTrigger id={fieldId('organizerClubSlug')} className={cn(autoFilled.has('organizerClubSlug') && autoFieldClass)}>
              <SelectValue placeholder="Verein auswählen" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Kein Verein</SelectItem>
              {clubs.map((club) => (
                <SelectItem key={club.slug} value={club.slug}>
                  {club.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        <div className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_2.5rem] items-end gap-x-2 gap-y-2 sm:gap-x-4">
          <div className="space-y-2">
            <FieldLabel htmlFor={fieldId('eventDate')} auto={autoFilled.has('eventDate')}>
              Datum *
            </FieldLabel>
            <Input {...inputProps('eventDate')} type="date" required />
          </div>
          <div className="space-y-2">
            <FieldLabel htmlFor={fieldId('eventTime')} auto={autoFilled.has('eventTime')}>
              Uhrzeit *
            </FieldLabel>
            <Input {...inputProps('eventTime')} type="time" required />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={addSlot}
            aria-label="Weiteren Tag hinzufügen"
            title="Weiteren Tag hinzufügen"
            className="text-primary"
          >
            <Plus className="h-4 w-4" />
          </Button>

          {extraSlots.map((slot, index) => (
            <div key={slot.id} className="contents animate-in fade-in slide-in-from-top-1">
              <Input
                type="date"
                name="extraDate"
                value={slot.date}
                required
                aria-label={`Datum Tag ${index + 2}`}
                onChange={(e) => updateSlot(slot.id, { date: e.target.value })}
              />
              <Input
                type="time"
                name="extraTime"
                value={slot.time}
                required
                aria-label={`Uhrzeit Tag ${index + 2}`}
                onChange={(e) => updateSlot(slot.id, { time: e.target.value })}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => removeSlot(slot.id)}
                aria-label={`Tag ${index + 2} entfernen`}
                title="Tag entfernen"
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
        {extraSlots.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {mode === 'edit'
              ? `Die ${extraSlots.length === 1 ? 'weitere Tag wird' : `${extraSlots.length} weiteren Tage werden`} als eigene Termine mit denselben Angaben und demselben Flyer angelegt.`
              : `Es werden ${extraSlots.length + 1} Termine mit denselben Angaben und demselben Flyer angelegt, einer pro Tag.`}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <FieldLabel htmlFor={fieldId('eventDescription')} auto={autoFilled.has('eventDescription')}>
          Beschreibung
        </FieldLabel>
        <Textarea
          {...inputProps('eventDescription')}
          rows={autoFilled.has('eventDescription') ? 6 : 3}
          placeholder="Beschreiben Sie die Veranstaltung..."
        />
      </div>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        {secondaryAction}
        <SubmitButton mode={mode} disabled={isBusy} />
      </div>
    </form>
  );
}

function FlyerFormatHint({ format }: { format: FlyerFormat }) {
  const Icon = format.orientation === 'landscape' ? RectangleHorizontal : RectangleVertical;
  return (
    <p className="flex items-center gap-1.5 text-muted-foreground">
      <Icon className="h-3.5 w-3.5" />
      {ORIENTATION_LABEL[format.orientation]} erkannt
      {format.width && format.height && (
        <span className="text-xs tabular-nums text-muted-foreground/70">
          ({format.width} × {format.height} px)
        </span>
      )}
    </p>
  );
}

function FlyerUploadStatus({ status, error }: { status: UploadStatus; error: string | null }) {
  if (status === 'preparing' || status === 'uploading') {
    return (
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        {status === 'preparing' ? 'Flyer wird vorbereitet…' : 'Flyer wird hochgeladen…'}
      </p>
    );
  }
  if (status === 'done') {
    return (
      <p className="flex items-center gap-1.5 font-medium text-green-700">
        <CheckCircle2 className="h-3.5 w-3.5" /> Flyer bereit
      </p>
    );
  }
  if (status === 'error') {
    return (
      <div className="space-y-0.5">
        <p className="flex items-start gap-1.5 font-medium text-destructive">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {error ?? 'Upload fehlgeschlagen.'}
        </p>
        <p className="pl-5 text-muted-foreground">Der Flyer wird beim Speichern nicht übernommen.</p>
      </div>
    );
  }
  return null;
}

function FlyerOcrStatus({ ocr }: { ocr: OcrState }) {
  if (ocr.status === 'running') {
    const percent = Math.round(ocr.progress * 100);
    return (
      <div className="space-y-1.5">
        <p className="flex items-center gap-1.5 text-muted-foreground">
          <ScanText className="h-3.5 w-3.5" />
          {ocr.phase === 'loading' ? 'Texterkennung wird geladen…' : `Flyer wird gelesen… ${percent}%`}
        </p>
        <Progress value={ocr.phase === 'loading' ? 5 + ocr.progress * 10 : 15 + percent * 0.85} className="h-1.5" />
      </div>
    );
  }
  if (ocr.status === 'done') {
    return ocr.filled.length > 0 ? (
      <p className="flex items-start gap-1.5 text-primary">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          {ocr.filled.length} {ocr.filled.length === 1 ? 'Feld' : 'Felder'} aus dem Flyer übernommen. Bitte prüfen.
        </span>
      </p>
    ) : ocr.found > 0 ? (
      <p className="text-muted-foreground">Alle erkannten Angaben sind schon ausgefüllt, es wurde nichts überschrieben.</p>
    ) : (
      <p className="text-muted-foreground">Keine Angaben erkannt. Bitte die Felder selbst ausfüllen.</p>
    );
  }
  if (ocr.status === 'error') {
    return <p className="text-muted-foreground">{ocr.message}</p>;
  }
  return null;
}
