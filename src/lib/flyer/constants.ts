export const FLYER_BUCKET = 'event-flyers';

/** Public URL prefix of objects in the flyer bucket, e.g. https://xyz.supabase.co/storage/v1/object/public/event-flyers/ */
export function getFlyerPublicPrefix(): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '');
  return `${base}/storage/v1/object/public/${FLYER_BUCKET}/`;
}

export function isOwnFlyerUrl(url: string | null | undefined): url is string {
  return Boolean(url && url.startsWith(getFlyerPublicPrefix()));
}
