// Matching people named in free text to bonds — plain code, no model.

// Latin letters incl. accents. Explicit ranges instead of \p{L}, which not
// every JS engine the app might run on supports.
const LETTER = 'A-Za-z0-9\\u00C0-\\u024F';
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Bond ids whose first name appears as a whole word in `text`. */
export function mentionedBonds(text: string, links: { id: number; name: string }[]): number[] {
  return links
    .filter((l) => {
      const first = l.name.trim().split(/\s+/)[0];
      return first.length >= 2 && new RegExp(`(^|[^${LETTER}])${escape(first)}($|[^${LETTER}])`, 'i').test(text);
    })
    .map((l) => l.id);
}
