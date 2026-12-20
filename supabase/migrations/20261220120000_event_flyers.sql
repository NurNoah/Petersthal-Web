-- Flyer für Veranstaltungen
-- Einmal im Supabase Dashboard → SQL Editor ausführen.

-- 1) Spalte für die öffentliche Flyer-URL
alter table public.events
  add column if not exists flyer_url text;

-- 2) Öffentlicher Storage-Bucket für die Flyer-Bilder (max. 10 MB, nur Bilder).
--    Hochgeladen wird ausschließlich über signierte Upload-URLs, die der Server
--    (Service-Role) nach dem Admin-Login ausstellt – es braucht daher keine
--    Insert-Policy für anonyme Nutzer.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-flyers',
  'event-flyers',
  true,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
