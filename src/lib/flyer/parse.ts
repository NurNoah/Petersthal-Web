/**
 * Heuristics that turn the text of an event flyer (OCR or PDF text layer) into
 * event form fields. Pure functions – no browser APIs – so they can be unit tested.
 */

export interface FlyerTextLine {
  text: string;
  /** Visual text height in px – used to find the headline. */
  height: number;
  /** 0–100 (PDF text layer: 100) */
  confidence: number;
  top: number;
  left: number;
  /** Lines that belong to the same text block share a paragraph id. */
  paragraph: number;
}

export interface FlyerClubHint {
  slug: string;
  keywords: string[];
}

export interface ParsedFlyer {
  title?: string;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:MM
  location?: string;
  description?: string;
  organizerClubSlug?: string;
}

const MONTHS: Array<[RegExp, number]> = [
  [/^jan/, 1],
  [/^feb/, 2],
  [/^(m[aä]r|maer)/, 3],
  [/^apr/, 4],
  [/^mai/, 5],
  [/^jun/, 6],
  [/^jul/, 7],
  [/^aug/, 8],
  [/^sep/, 9],
  [/^okt|^oct/, 10],
  [/^nov/, 11],
  [/^de[zc]/, 12],
];

const MONTH_PATTERN =
  'Januar|Jänner|Jan|Februar|Feb|März|Maerz|Marz|Mär|Mar|April|Apr|Mai|Juni|Jun|Juli|Jul|August|Aug|September|Sept|Sep|Oktober|Okt|November|Nov|Dezember|Dez';

/** Fix typical OCR confusions inside numbers (19:OO → 19:00, l4.03. → 14.03.). */
export function normalizeDigits(text: string): string {
  return text
    .replace(/[–—]/g, '-')
    .replace(/[‚‘’´`]/g, "'")
    .replace(
      /(?<![A-Za-zÄÖÜäöüß])[0-9OoIl:.]*[0-9][0-9OoIl:.]*(?![A-Za-zÄÖÜäöüß])/g,
      (token) => token.replace(/[Oo]/g, '0').replace(/[Il]/g, '1')
    );
}

function monthFromName(name: string): number | null {
  const lower = name.toLowerCase();
  for (const [pattern, month] of MONTHS) {
    if (pattern.test(lower)) return month;
  }
  return null;
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function resolveYear(yearText: string | undefined, month: number, day: number, today: Date): number {
  if (yearText) {
    const raw = Number(yearText);
    const year = yearText.length === 2 ? 2000 + raw : raw;
    // Ignore implausible years (e.g. a misread time like "1930")
    if (year >= today.getFullYear() - 1 && year <= today.getFullYear() + 3) return year;
  }
  // No year on the flyer: take the next occurrence of that day.
  const thisYear = today.getFullYear();
  const candidate = new Date(thisYear, month - 1, day);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return candidate < startOfToday ? thisYear + 1 : thisYear;
}

interface Candidate<T> {
  value: T;
  score: number;
  lineIndex: number;
}

const SECONDARY_DATE_CONTEXT = /(anmeld|vorverkauf|vvk|einsende|bis\s*(zum|spätestens)|spätestens|meldeschluss|stand:|gültig)/i;

export function findDates(lines: FlyerTextLine[], today: Date): Array<Candidate<string>> {
  const candidates: Array<Candidate<string>> = [];
  const maxHeight = Math.max(1, ...lines.map((l) => l.height));

  lines.forEach((line, lineIndex) => {
    const text = normalizeDigits(line.text);
    const found: Array<{ iso: string; index: number }> = [];

    // "14. März 2026", "Sa, 14. Mär", "14.-16. Juni" (range → first day)
    const named = new RegExp(
      `(\\d{1,2})\\s*\\.?\\s*(?:(?:-|bis|u\\.|und|&)\\s*\\d{1,2}\\s*\\.?\\s*)?(${MONTH_PATTERN})\\.?(?:\\s*(\\d{4}))?(?![a-zäöü])`,
      'gi'
    );
    for (const m of text.matchAll(named)) {
      const day = Number(m[1]);
      const month = monthFromName(m[2]);
      if (!month) continue;
      const iso = toIsoDate(resolveYear(m[3], month, day, today), month, day);
      if (iso) found.push({ iso, index: m.index ?? 0 });
    }

    // "14.03.2026", "14.3.26", "14.03." – a second dot (or a year) is required so "19.30 Uhr" is not a date.
    // Ranges like "14.-16.03." resolve to the first day.
    // A year is only taken when it follows directly ("14.03.26") or as 4 digits ("14.03. 2026"),
    // so "14.03. 19 Uhr" does not become 2019.
    const numeric = /(?<![\d.])(\d{1,2})\.\s*(?:-\s*\d{1,2}\.\s*)?(\d{1,2})\.(?:(\d{4}|\d{2})(?!\d)|\s+(\d{4})(?!\d)(?!\s*uhr))?/gi;
    for (const m of text.matchAll(numeric)) {
      const day = Number(m[1]);
      const month = Number(m[2]);
      const iso = toIsoDate(resolveYear(m[3] ?? m[4], month, day, today), month, day);
      if (iso) found.push({ iso, index: m.index ?? 0 });
    }

    for (const { iso, index } of found) {
      const before = text.slice(Math.max(0, index - 30), index);
      let score = 1 + line.height / maxHeight; // prominent dates are usually the event date
      if (SECONDARY_DATE_CONTEXT.test(before) || SECONDARY_DATE_CONTEXT.test(text)) score -= 1.5;
      if (/(datum|wann|am\b|termin)/i.test(before)) score += 0.5;
      candidates.push({ value: iso, score, lineIndex });
    }
  });

  return candidates;
}

// "14-17 Uhr", "14:30 bis 17 Uhr" → start time
const TIME_RANGE =
  /(?<![\d.:])([01]?\d|2[0-3])(?:[:.]([0-5]\d))?\s*(?:-|bis)\s*(?:[01]?\d|2[0-3])(?:[:.][0-5]\d)?\s*(?:uhr|h\b)/gi;
// "19:30", "19.30 Uhr", "19:30h"
const CLOCK_TIME = /(?<![\d.:])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d.])(\s*(?:uhr|h\b))?/gi;
// "19 Uhr", "ab 20h"
const HOUR_TIME = /(?<![\d.:])([01]?\d|2[0-3])\s*(?:uhr|h\b)/gi;
// "19³⁰ Uhr" is often read as "1930 Uhr"
const COMPACT_TIME = /(?<![\d.:])([01]\d|2[0-3])([0-5]\d)\s*uhr/gi;

export function findTimes(lines: FlyerTextLine[]): Array<Candidate<string>> {
  const candidates: Array<Candidate<string>> = [];

  lines.forEach((line, lineIndex) => {
    const text = normalizeDigits(line.text);
    const covered: Array<[number, number]> = [];
    const isCovered = (index: number) => covered.some(([start, end]) => index >= start && index < end);

    const add = (hours: string, minutes: string, index: number, hasUhr: boolean) => {
      const before = text.slice(Math.max(0, index - 18), index).toLowerCase();
      let score = hasUhr ? 1.2 : 1;
      if (/(beginn|start|anpfiff|los\s*geht|ab\b|um\b)/.test(before)) score += 1;
      if (/(einlass|ende|bis\b|schluss|öffnung)/.test(before)) score -= 1;
      candidates.push({ value: `${hours.padStart(2, '0')}:${minutes}`, score, lineIndex });
    };

    for (const m of text.matchAll(TIME_RANGE)) {
      const index = m.index ?? 0;
      add(m[1], m[2] ?? '00', index, true);
      covered.push([index, index + m[0].length]);
    }
    for (const m of text.matchAll(CLOCK_TIME)) {
      const index = m.index ?? 0;
      const hasUhr = Boolean(m[3]);
      // "14.03" without "Uhr" is most likely a date, not a time
      if (isCovered(index) || (m[0].includes('.') && !hasUhr)) continue;
      add(m[1], m[2], index, hasUhr);
    }
    for (const m of text.matchAll(HOUR_TIME)) {
      const index = m.index ?? 0;
      if (!isCovered(index)) add(m[1], '00', index, true);
    }
    for (const m of text.matchAll(COMPACT_TIME)) {
      const index = m.index ?? 0;
      if (!isCovered(index)) add(m[1], m[2], index, true);
    }
  });

  return candidates;
}

const VENUE_PATTERN =
  /(zelt|halle|stadl|stadel|gasthof|gasthaus|wirtschaft|bergstube|kiosk|dorfplatz|festplatz|kirchplatz|feuerwehrhaus|gerätehaus|geraetehaus|pfarrheim|pfarrsaal|kirche|kapelle|sportplatz|sportheim|vereinsheim|schützenheim|schuetzenheim|musikheim|probelokal|schule|rottachsee|seebühne|strandbad|saal|alpe|hütte|huette|biergarten|stüble|stueble)/i;
const ADDRESS_PATTERN = /[a-zäöüß-]+(straße|strasse|str\.|weg|gasse|platz)\s*\d+/i;
const LOCATION_LABEL = /^\s*(ort|wo|location|treffpunkt|veranstaltungsort|wo\?)\s*[:\-–]\s*(.+)$/i;

function cleanLocation(text: string): string {
  return text
    .replace(LOCATION_LABEL, '$2')
    .replace(/^\s*(?:im|in\s+der|in\s+die|in\s+den|auf\s+dem|auf\s+der|beim|am|an\s+der|im\s+und\s+am)\s+/i, '')
    .replace(/[|•·]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s,.;:-]+$/, '')
    .trim();
}

function scoreLocation(text: string): number {
  // Club names like "Musikkapelle" must not count as a venue ("Kapelle")
  const venueText = text.replace(/(musik|blas)kapelle/gi, '');
  let score = 0;
  if (LOCATION_LABEL.test(text)) score += 3;
  if (VENUE_PATTERN.test(venueText)) score += 2;
  if (ADDRESS_PATTERN.test(text)) score += 1.5;
  if (score <= 0) return 0;
  if (/petersthal/i.test(text)) score += 0.5;
  if (/^\s*(im|in der|auf dem|beim|am)\s/i.test(text)) score += 0.5;
  if (/(lädt|laden|präsentier|veranstalt|einladung|herzlich)/i.test(text)) score -= 2;
  // long sentences rarely are a venue
  if (text.split(/\s+/).length > 9) score -= 1.5;
  return score;
}

export function findLocation(lines: FlyerTextLine[]): Candidate<string> | null {
  let best: Candidate<string> | null = null;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const text = lines[lineIndex].text.trim();
    if (text.length < 3 || text.length > 120) continue;
    // "So, 8. Feb. | 14-17 Uhr | Turnhalle" → look at each segment separately
    const segments = [text, ...text.split(/\s*[|•·]\s*|\s{3,}/)].filter(
      (segment, index, all) => segment.length >= 3 && segment.length <= 80 && all.indexOf(segment) === index
    );
    for (const segment of segments) {
      // Segments without dates/times make cleaner locations
      const hasDateOrTime = /\d{1,2}\s*[.:]\s*\d{0,2}|\buhr\b/i.test(normalizeDigits(segment));
      const score = scoreLocation(segment) - (hasDateOrTime ? 0.75 : 0);
      if (score <= 0) continue;
      const value = cleanLocation(segment);
      if (value.length >= 3 && (!best || score > best.score)) best = { value, score, lineIndex };
    }
  }

  return best;
}

export function findClub(fullText: string, clubs: FlyerClubHint[]): string | undefined {
  const lower = fullText.toLowerCase();
  let best: { slug: string; hits: number } | undefined;
  for (const club of clubs) {
    const hits = club.keywords.filter((keyword) => lower.includes(keyword.toLowerCase())).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { slug: club.slug, hits };
  }
  return best?.slug;
}

function letterRatio(text: string): number {
  const letters = text.match(/[a-zäöüß]/gi)?.length ?? 0;
  return letters / Math.max(1, text.replace(/\s/g, '').length);
}

export function isUsefulLine(line: FlyerTextLine): boolean {
  const text = line.text.trim();
  if (text.length < 3) return false;
  if (line.confidence < 55) return false;
  if ((text.match(/[a-zäöüß0-9]/gi)?.length ?? 0) < 2) return false;
  return letterRatio(text) >= 0.45 || /\d/.test(text);
}

/** "GROSSES SOMMERFEST" → "Grosses Sommerfest"; short acronyms (TSV, FFW) stay upper case. */
export function tidyTitle(text: string): string {
  const cleaned = text
    .replace(/[|_~«»"“”„]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–:.,!]+|[\s\-–:,]+$/g, '')
    .trim();
  const letters = cleaned.replace(/[^a-zäöüß]/gi, '');
  const isAllCaps = letters.length > 3 && letters === letters.toUpperCase();
  if (!isAllCaps) return cleaned;
  return cleaned
    .split(/\s+/)
    .map((word) => {
      const wordLetters = word.replace(/[^a-zäöüß]/gi, '');
      if (wordLetters.length <= 4 && /^[A-ZÄÖÜ]+$/.test(wordLetters)) return word;
      return word.charAt(0) + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function isDateOrTimeOnly(text: string): boolean {
  const stripped = normalizeDigits(text)
    .replace(new RegExp(MONTH_PATTERN, 'gi'), '')
    .replace(/(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|mo|di|mi|do|fr|sa|so|uhr|ab|beginn|einlass|am|um)\b\.?/gi, '')
    .replace(/[\d\s.,:\-/|]+/g, '');
  return stripped.length <= 2;
}

export function findTitle(
  lines: FlyerTextLine[],
  excluded: Set<number>
): { title: string; lineIndexes: number[] } | null {
  const usable = lines
    .map((line, index) => ({ line, index }))
    .filter(
      ({ line, index }) =>
        !excluded.has(index) &&
        isUsefulLine(line) &&
        letterRatio(line.text) >= 0.6 &&
        (line.text.match(/[a-zäöüß]/gi)?.length ?? 0) >= 3 &&
        !isDateOrTimeOnly(line.text)
    );
  if (usable.length === 0) return null;

  const biggest = usable.reduce((a, b) => (b.line.height > a.line.height ? b : a));
  const picked = [biggest];

  // Headlines often wrap over two or three lines with the same font size.
  const sorted = [...usable].sort((a, b) => a.line.top - b.line.top);
  const position = sorted.findIndex((entry) => entry.index === biggest.index);
  const similar = (entry: (typeof usable)[number]) =>
    entry.line.height >= biggest.line.height * 0.72 && entry.line.height <= biggest.line.height * 1.35;

  for (const direction of [-1, 1]) {
    let current = sorted[position];
    for (let step = 1; step <= 2; step++) {
      const next = sorted[position + direction * step];
      if (!next || !similar(next)) break;
      const gap =
        direction > 0
          ? next.line.top - (current.line.top + current.line.height)
          : current.line.top - (next.line.top + next.line.height);
      if (gap > biggest.line.height * 0.9) break;
      picked.push(next);
      current = next;
    }
  }

  picked.sort((a, b) => a.line.top - b.line.top);
  // "CHRISTBAUM-" + "VERSTEIGERUNG" → one word (line-break hyphen)
  const joined = picked
    .map((entry) => entry.line.text.trim())
    .reduce((acc, part) => (acc && /[a-zäöüß]-$/i.test(acc) && /^[a-zäöüß]/i.test(part) ? acc.slice(0, -1) + part : acc ? `${acc} ${part}` : part), '');
  const title = tidyTitle(joined);
  if (title.length < 3) return null;
  return { title: title.slice(0, 120), lineIndexes: picked.map((entry) => entry.index) };
}

function buildDescription(lines: FlyerTextLine[], excluded: Set<number>): string | undefined {
  const paragraphs: string[] = [];
  let currentParagraph: number | null = null;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join(' ').replace(/\s{2,}/g, ' ').trim();
    if (text) paragraphs.push(text);
    buffer = [];
  };

  lines.forEach((line, index) => {
    if (excluded.has(index) || !isUsefulLine(line)) return;
    if (currentParagraph !== null && line.paragraph !== currentParagraph) flush();
    currentParagraph = line.paragraph;
    buffer.push(normalizeDigits(line.text.trim()).replace(/\s*[|]+\s*/g, ' · '));
  });
  flush();

  const description = paragraphs.join('\n').trim();
  if (description.length < 8) return undefined;
  return description.length > 700 ? `${description.slice(0, 697).trimEnd()}…` : description;
}

function pickBest<T>(candidates: Array<Candidate<T>>): Candidate<T> | undefined {
  return candidates.reduce<Candidate<T> | undefined>(
    (best, candidate) => (!best || candidate.score > best.score ? candidate : best),
    undefined
  );
}

export function parseFlyerText(
  lines: FlyerTextLine[],
  options: { today?: Date; clubs?: FlyerClubHint[] } = {}
): ParsedFlyer {
  const today = options.today ?? new Date();
  const cleanLines = lines
    .map((line) => ({ ...line, text: line.text.replace(/\s+/g, ' ').trim() }))
    .filter((line) => line.text.length > 0);

  const result: ParsedFlyer = {};

  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const dates = findDates(cleanLines, today).map((candidate) => ({
    ...candidate,
    // past dates on a new flyer are unlikely to be the event date
    score: new Date(`${candidate.value}T00:00:00`) < startOfToday ? candidate.score - 2 : candidate.score,
  }));
  const date = pickBest(dates);
  if (date) result.date = date.value;

  const time = pickBest(findTimes(cleanLines));
  if (time) result.time = time.value;

  const location = findLocation(cleanLines);
  if (location) result.location = location.value;

  const excluded = new Set<number>();
  if (location) excluded.add(location.lineIndex);
  const title = findTitle(cleanLines, excluded);
  if (title) {
    result.title = title.title;
    title.lineIndexes.forEach((index) => excluded.add(index));
  }

  const description = buildDescription(cleanLines, new Set(title?.lineIndexes ?? []));
  if (description) result.description = description;

  if (options.clubs) {
    const club = findClub(cleanLines.map((line) => line.text).join('\n'), options.clubs);
    if (club) result.organizerClubSlug = club;
  }

  return result;
}
