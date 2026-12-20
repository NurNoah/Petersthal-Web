import type { FlyerClubHint } from './parse';

/** Words on a flyer that point to the organising club (matched case-insensitively). */
export const flyerClubHints: FlyerClubHint[] = [
  { slug: 'tsv-petersthal', keywords: ['tsv', 'sportverein'] },
  { slug: 'kljb-petersthal', keywords: ['landjugend', 'kljb'] },
  { slug: 'trachtenverein-petersthal', keywords: ['trachtenverein', 'rottachtaler', 'trachtler'] },
  { slug: 'musikkapelle-petersthal', keywords: ['musikkapelle', 'blaskapelle'] },
  { slug: 'feuerwehr-petersthal', keywords: ['feuerwehr', 'ffw'] },
  { slug: 'jodlergruppe-petersthal', keywords: ['jodler'] },
  { slug: 'schuetzenverein-petersthal', keywords: ['schützen', 'schuetzen'] },
  { slug: 'theatergruppe-petersthal', keywords: ['theater'] },
  { slug: 'lebendiges-petersthal', keywords: ['lebendiges petersthal'] },
];
