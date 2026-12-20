/** Today's date in Petersthal as YYYY-MM-DD (independent of the server's time zone). */
export function todayInPetersthal(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(now);
}

/** An event is past once its day is over – events today can still be edited. */
export function isPastEventDate(date: string, now: Date = new Date()): boolean {
  return date.slice(0, 10) < todayInPetersthal(now);
}
