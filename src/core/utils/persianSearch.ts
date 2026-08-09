// ─── KARIXO PERSIAN-ROBUST SEARCH ─────────────────────────────────────────
// Normalizes Persian/Arabic text variants so search matches regardless of:
//   - ي (Arabic Yeh) vs ی (Persian Yeh), ك (Arabic Kaf) vs ک (Persian Kaf)
//   - ZWNJ / نیم‌فاصله, ZWJ and directional marks
//   - Persian / Arabic-Indic / ASCII digits
//   - Latin case differences
//
// IMPORTANT: every substitution below is a single-character-to-single-
// character mapping. This keeps `normalizePersian(text)` exactly the same
// length (in UTF-16 code units) as `text`, which means offsets found in the
// normalized string are always valid offsets into the ORIGINAL string —
// this is what makes highlight-range mapping correct and cheap.

const CHAR_MAP: Record<string, string> = {
  // Arabic ↔ Persian letterforms
  "ي": "ی",
  "ك": "ک",
  "ة": "ه",
  "أ": "ا",
  "إ": "ا",
  "آ": "ا",
  // Arabic-Indic digits → ASCII
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
  // Persian digits → ASCII
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
  "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  // Invisible formatting characters (incl. نیم‌فاصله / ZWNJ) → space
  "\u200c": " ",
  "\u200d": " ",
  "\u200e": " ",
  "\u200f": " ",
  "\u0640": " ", // Arabic tatweel
};

/** Normalizes a single string while preserving its UTF-16 length exactly. */
export function normalizePersian(input: string): string {
  let out = "";
  for (const ch of input) {
    out += (CHAR_MAP[ch] ?? ch).toLowerCase();
  }
  return out;
}

/** True when `query` appears anywhere inside `text`, ignoring the variants above. */
export function matchesQuery(text: string, query: string): boolean {
  const q = normalizePersian(query.trim());
  if (!q) return true;
  return normalizePersian(text).includes(q);
}

/**
 * Returns every [start, end) range (in ORIGINAL string offsets) where
 * `query` matches inside `text`. Used to highlight matched substrings.
 */
export function getHighlightRanges(text: string, query: string): Array<[number, number]> {
  const q = normalizePersian(query.trim());
  if (!q) return [];
  const t = normalizePersian(text);
  const ranges: Array<[number, number]> = [];
  let from = 0;
  while (from <= t.length - q.length) {
    const idx = t.indexOf(q, from);
    if (idx === -1) break;
    ranges.push([idx, idx + q.length]);
    from = idx + q.length;
  }
  return ranges;
}

/** Simple relevance score: exact > starts-with > contains. Lower is better. */
export function relevanceScore(text: string, query: string): number {
  const t = normalizePersian(text);
  const q = normalizePersian(query.trim());
  if (!q) return 2;
  if (t === q) return 0;
  if (t.startsWith(q)) return 1;
  return 2;
}
