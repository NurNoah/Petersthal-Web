/**
 * Flyer format (Hochformat / Querformat).
 *
 * The pixel size is stored in the file name of every uploaded flyer, e.g.
 * `2026/5e21…-1754x1240.jpg`, so pages can choose the right layout while rendering on the
 * server, without an extra database column. Flyers without a size in the name (uploaded
 * before this existed) are treated as Hochformat.
 */

export type FlyerOrientation = 'portrait' | 'landscape';

export interface FlyerFormat {
  orientation: FlyerOrientation;
  /** width / height */
  ratio: number;
  width: number | null;
  height: number | null;
}

/** Up to here a flyer still counts as Hochformat (square flyers included). */
const LANDSCAPE_FROM_RATIO = 1.1;
const DEFAULT_RATIO = 3 / 4;
const SIZE_IN_NAME = /-(\d{2,5})x(\d{2,5})\.(?:jpe?g|png|webp)(?:[?#].*)?$/i;

export function orientationFromSize(width: number, height: number): FlyerOrientation {
  return width / height >= LANDSCAPE_FROM_RATIO ? 'landscape' : 'portrait';
}

export function formatFromSize(width: number, height: number): FlyerFormat {
  return { orientation: orientationFromSize(width, height), ratio: width / height, width, height };
}

export const UNKNOWN_FLYER_FORMAT: FlyerFormat = {
  orientation: 'portrait',
  ratio: DEFAULT_RATIO,
  width: null,
  height: null,
};

export function getFlyerFormat(url: string | null | undefined): FlyerFormat {
  const match = url?.match(SIZE_IN_NAME);
  if (!match) return UNKNOWN_FLYER_FORMAT;
  const width = Number(match[1]);
  const height = Number(match[2]);
  return width > 0 && height > 0 ? formatFromSize(width, height) : UNKNOWN_FLYER_FORMAT;
}

/** `-1754x1240` for the file name, or '' when the size is not usable. */
export function flyerSizeSuffix(width: unknown, height: unknown): string {
  const valid = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value >= 10 && value <= 20000;
  return valid(width) && valid(height) ? `-${width}x${height}` : '';
}

/** Shape for thumbnails: the real one, kept within bounds so extreme banners stay readable. */
export function thumbnailRatio(format: FlyerFormat): number {
  const [min, max] = format.orientation === 'landscape' ? [LANDSCAPE_FROM_RATIO, 2] : [0.6, LANDSCAPE_FROM_RATIO];
  return Math.min(max, Math.max(min, format.ratio));
}

export const ORIENTATION_LABEL: Record<FlyerOrientation, string> = {
  portrait: 'Hochformat',
  landscape: 'Querformat',
};
