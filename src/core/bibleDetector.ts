// Port of core/bible_detector.ts — scans transcription text for Bible verse references.

export const BIBLE_BOOKS: Record<string, string[]> = {
  // Old Testament
  Genesis: ['genesis', 'gen', 'ge', 'gn'],
  Exodus: ['exodus', 'exo', 'ex', 'exod'],
  Leviticus: ['leviticus', 'lev', 'le', 'lv'],
  Numbers: ['numbers', 'num', 'nu', 'nb'],
  Deuteronomy: ['deuteronomy', 'deut', 'deu', 'dt', 'de'],
  Joshua: ['joshua', 'josh', 'jos', 'jsh'],
  Judges: ['judges', 'judg', 'jdg', 'jg', 'jdgs'],
  Ruth: ['ruth', 'rut', 'rth'],
  '1 Samuel': ['1 samuel', '1samuel', '1sam', '1sa', '1sm', 'i samuel', 'first samuel'],
  '2 Samuel': ['2 samuel', '2samuel', '2sam', '2sa', '2sm', 'ii samuel', 'second samuel'],
  '1 Kings': ['1 kings', '1kings', '1kgs', '1ki', 'i kings', 'first kings'],
  '2 Kings': ['2 kings', '2kings', '2kgs', '2ki', 'ii kings', 'second kings'],
  '1 Chronicles': ['1 chronicles', '1chronicles', '1chr', '1ch', 'i chronicles', 'first chronicles'],
  '2 Chronicles': ['2 chronicles', '2chronicles', '2chr', '2ch', 'ii chronicles', 'second chronicles'],
  Ezra: ['ezra', 'ezr'],
  Nehemiah: ['nehemiah', 'neh', 'ne'],
  Esther: ['esther', 'est', 'esth'],
  Job: ['job', 'jb'],
  Psalms: ['psalms', 'psalm', 'psa', 'ps', 'pss'],
  Proverbs: ['proverbs', 'prov', 'pro', 'prv', 'pv'],
  Ecclesiastes: ['ecclesiastes', 'eccl', 'ecc', 'qoh', 'eccles'],
  'Song of Solomon': ['song of solomon', 'song of songs', 'song', 'sos', 'ss', 'cant', 'canticles'],
  Isaiah: ['isaiah', 'isa', 'is'],
  Jeremiah: ['jeremiah', 'jer', 'je', 'jr'],
  Lamentations: ['lamentations', 'lam', 'la'],
  Ezekiel: ['ezekiel', 'ezek', 'eze', 'ezk'],
  Daniel: ['daniel', 'dan', 'da', 'dn'],
  Hosea: ['hosea', 'hos', 'ho'],
  Joel: ['joel', 'jol', 'joe', 'jl'],
  Amos: ['amos', 'amo', 'am'],
  Obadiah: ['obadiah', 'obad', 'oba', 'ob'],
  Jonah: ['jonah', 'jon', 'jnh'],
  Micah: ['micah', 'mic', 'mi'],
  Nahum: ['nahum', 'nah', 'na'],
  Habakkuk: ['habakkuk', 'hab', 'hb'],
  Zephaniah: ['zephaniah', 'zeph', 'zep', 'zp'],
  Haggai: ['haggai', 'hag', 'hg'],
  Zechariah: ['zechariah', 'zech', 'zec', 'zc'],
  Malachi: ['malachi', 'mal', 'ml'],
  // New Testament
  Matthew: ['matthew', 'matt', 'mat', 'mt'],
  Mark: ['mark', 'mrk', 'mar', 'mk', 'mr'],
  Luke: ['luke', 'luk', 'lk'],
  John: ['john', 'joh', 'jn', 'jhn'],
  Acts: ['acts', 'act', 'ac'],
  Romans: ['romans', 'rom', 'ro', 'rm'],
  '1 Corinthians': ['1 corinthians', '1corinthians', '1cor', '1co', 'i corinthians', 'first corinthians'],
  '2 Corinthians': ['2 corinthians', '2corinthians', '2cor', '2co', 'ii corinthians', 'second corinthians'],
  Galatians: ['galatians', 'gal', 'ga'],
  Ephesians: ['ephesians', 'eph', 'ephes'],
  Philippians: ['philippians', 'phil', 'php', 'pp'],
  Colossians: ['colossians', 'col', 'co'],
  '1 Thessalonians': ['1 thessalonians', '1thessalonians', '1thess', '1th', 'i thessalonians', 'first thessalonians'],
  '2 Thessalonians': ['2 thessalonians', '2thessalonians', '2thess', '2th', 'ii thessalonians', 'second thessalonians'],
  '1 Timothy': ['1 timothy', '1timothy', '1tim', '1ti', 'i timothy', 'first timothy'],
  '2 Timothy': ['2 timothy', '2timothy', '2tim', '2ti', 'ii timothy', 'second timothy'],
  Titus: ['titus', 'tit', 'ti'],
  Philemon: ['philemon', 'phlm', 'phm', 'pm'],
  Hebrews: ['hebrews', 'heb', 'he'],
  James: ['james', 'jas', 'jm'],
  '1 Peter': ['1 peter', '1peter', '1pet', '1pe', 'i peter', 'first peter'],
  '2 Peter': ['2 peter', '2peter', '2pet', '2pe', 'ii peter', 'second peter'],
  '1 John': ['1 john', '1john', '1jn', '1jo', 'i john', 'first john'],
  '2 John': ['2 john', '2john', '2jn', '2jo', 'ii john', 'second john'],
  '3 John': ['3 john', '3john', '3jn', '3jo', 'iii john', 'third john'],
  Jude: ['jude', 'jud', 'jd'],
  Revelation: ['revelation', 'revelations', 'rev', 're', 'rv', 'the revelation'],
};

const ABBREV_TO_CANONICAL: Record<string, string> = {};
for (const [canonical, aliases] of Object.entries(BIBLE_BOOKS)) {
  for (const alias of aliases) {
    ABBREV_TO_CANONICAL[alias.toLowerCase()] = canonical;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SORTED_ALIASES = Object.keys(ABBREV_TO_CANONICAL).sort((a, b) => b.length - a.length);
const ALIAS_PATTERN = SORTED_ALIASES.map(escapeRegex).join('|');

const BOOK_RE = `(?:book\\s+of\\s+)?(${ALIAS_PATTERN})`;
const CH_RE = `(?:chapter|chap|ch\\.?)?\\s*`;
const NUM_RE = `(\\d+)`;
const SEP_RE = `(?:\\s*:\\s*|\\s+(?:verses?|ver\\.?|v\\.?)\\s*)`;
const END_RE = `(?:\\s*[-–—]\\s*(\\d+)|(?:\\s+(?:through|thru|to|and)\\s+(\\d+)))?`;

const VERSE_PATTERN_SOURCE = `(?<!\\w)${BOOK_RE}[\\s,]+${CH_RE}${NUM_RE}(?:${SEP_RE}${NUM_RE}${END_RE})?`;

export interface VerseMatch {
  rawText: string;
  book: string;
  chapter: number;
  verseStart: number | null;
  verseEnd: number | null;
  startPos: number;
  endPos: number;
  confidence: number;
  reference: string;
}

export function formatReference(
  book: string,
  chapter: number,
  verseStart: number | null,
  verseEnd: number | null
): string {
  let ref = `${book} ${chapter}`;
  if (verseStart !== null) {
    ref += `:${verseStart}`;
    if (verseEnd !== null && verseEnd !== verseStart) {
      ref += `-${verseEnd}`;
    }
  }
  return ref;
}

export class BibleDetector {
  private seen = new Set<string>();

  reset(): void {
    this.seen.clear();
  }

  detect(text: string, deduplicate = true): VerseMatch[] {
    const regex = new RegExp(VERSE_PATTERN_SOURCE, 'gi');
    const matches: VerseMatch[] = [];
    let m: RegExpExecArray | null;

    while ((m = regex.exec(text)) !== null) {
      const rawBook = (m[1] || '').toLowerCase();
      const canonical = ABBREV_TO_CANONICAL[rawBook];
      if (!canonical) continue;

      const chapter = parseInt(m[2], 10);
      const verseStart = m[3] ? parseInt(m[3], 10) : null;
      const verseEndRaw = m[4] || m[5];
      const verseEnd = verseEndRaw ? parseInt(verseEndRaw, 10) : null;
      const reference = formatReference(canonical, chapter, verseStart, verseEnd);

      if (deduplicate && this.seen.has(reference)) {
        continue;
      }
      if (deduplicate) {
        this.seen.add(reference);
      }

      matches.push({
        rawText: m[0].trim(),
        book: canonical,
        chapter,
        verseStart,
        verseEnd,
        startPos: m.index,
        endPos: m.index + m[0].length,
        confidence: 1.0,
        reference,
      });
    }

    return matches;
  }

  // Highlight-only pass that never skips already-seen references so repeated mentions still highlight in transcript.
  findAllSpans(text: string): VerseMatch[] {
    return this.detect(text, false);
  }
}
