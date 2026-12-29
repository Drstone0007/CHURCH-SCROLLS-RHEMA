// Port of core/bible_preview.py — loads local KJV canon JSON for offline verse preview.

export interface BiblePreview {
  edition: string;
  reference: string;
  body: string;
  found: boolean;
  note: string;
}

const REFERENCE_RE = /^(?<book>.+?)\s+(?<chapter>\d+)(?::(?<start>\d+)(?:-(?<end>\d+))?)?$/;
const CHAPTER_KEY_RE = /^(?<book>.+?)\s+(?<chapter>\d+):(?<verse>\d+)$/;

export function cleanVerseText(text: string): string {
  return text.replace(/^[#\s]+/, '').trim();
}

export class BiblePreviewLibrary {
  private cache = new Map<string, Record<string, string>>();
  private loading = new Map<string, Promise<Record<string, string>>>();
  private editions = ['KJV'];

  availableEditions(): string[] {
    return [...this.editions];
  }

  async loadEdition(requestedEdition = 'KJV'): Promise<{ edition: string; verses: Record<string, string>; note: string }> {
    const { edition, note } = this.resolveEdition(requestedEdition);
    const cached = this.cache.get(edition);
    if (cached) {
      return { edition, verses: cached, note };
    }

    let pending = this.loading.get(edition);
    if (!pending) {
      pending = fetch(`/canons/${encodeURIComponent(edition)}/verses.json`)
        .then((res) => {
          if (!res.ok) {
            throw new Error(`Failed to load canon ${edition} (${res.status})`);
          }
          return res.json() as Promise<Record<string, string>>;
        })
        .then((data) => {
          this.cache.set(edition, data);
          return data;
        })
        .finally(() => {
          this.loading.delete(edition);
        });
      this.loading.set(edition, pending);
    }

    const verses = await pending;
    return { edition, verses, note };
  }

  getPreviewSync(reference: string, requestedEdition = 'KJV'): BiblePreview {
    const { edition, note: editionNote } = this.resolveEdition(requestedEdition);
    const verses = this.cache.get(edition);
    if (!verses) {
      return {
        edition,
        reference,
        body: `Loading local ${edition} canon…`,
        found: false,
        note: 'Loading canon',
      };
    }
    return this.buildPreview(reference, edition, verses, editionNote);
  }

  async getPreview(reference: string, requestedEdition = 'KJV'): Promise<BiblePreview> {
    try {
      const { edition, verses, note } = await this.loadEdition(requestedEdition);
      return this.buildPreview(reference, edition, verses, note);
    } catch (err) {
      return {
        edition: requestedEdition || 'KJV',
        reference,
        body: `Could not load local canon file (${err instanceof Error ? err.message : 'error'}).`,
        found: false,
        note: 'Preview unavailable',
      };
    }
  }

  private resolveEdition(requestedEdition: string): { edition: string; note: string } {
    const req = requestedEdition.trim();
    if (req) {
      const match = this.editions.find((e) => e.toLowerCase() === req.toLowerCase());
      if (match) return { edition: match, note: '' };
    }
    const fallback = this.editions[0];
    if (req && req.toLowerCase() !== fallback.toLowerCase()) {
      return { edition: fallback, note: `Using ${fallback}; ${req} was not found.` };
    }
    return { edition: fallback, note: '' };
  }

  private buildPreview(
    reference: string,
    edition: string,
    verses: Record<string, string>,
    editionNote: string
  ): BiblePreview {
    const trimmed = reference.trim();
    const match = REFERENCE_RE.exec(trimmed);
    if (!match || !match.groups) {
      return {
        edition,
        reference: trimmed,
        body: 'This reference format cannot be previewed yet.',
        found: false,
        note: editionNote || 'Preview unavailable',
      };
    }

    const book = match.groups.book.trim();
    const chapter = parseInt(match.groups.chapter, 10);
    const verseStart = match.groups.start ? parseInt(match.groups.start, 10) : null;
    const verseEnd = match.groups.end ? parseInt(match.groups.end, 10) : null;

    if (verseStart === null) {
      return this.previewChapter(book, chapter, verses, edition, trimmed, editionNote);
    }
    return this.previewRange(
      book,
      chapter,
      verseStart,
      verseEnd ?? verseStart,
      verses,
      edition,
      trimmed,
      editionNote
    );
  }

  private previewRange(
    book: string,
    chapter: number,
    verseStart: number,
    verseEnd: number,
    verses: Record<string, string>,
    edition: string,
    reference: string,
    editionNote: string
  ): BiblePreview {
    const lines: string[] = [];
    const missing: number[] = [];
    const safeEnd = Math.max(verseStart, Math.min(verseEnd, verseStart + 40));

    // Resolve book name case-insensitively (handles "Psalm" vs "Psalms" too)
    const canonicalBook = this.findMatchingBookKey(book, chapter, verseStart, verses);

    for (let v = verseStart; v <= safeEnd; v++) {
      const key = `${canonicalBook} ${chapter}:${v}`;
      const text = verses[key];
      if (!text) {
        missing.push(v);
        continue;
      }
      lines.push(`${v}  ${cleanVerseText(text)}`);
    }

    if (lines.length === 0) {
      return {
        edition,
        reference,
        body: `No local text was found for ${reference} in ${edition}.`,
        found: false,
        note: editionNote || 'Preview unavailable',
      };
    }

    const notes: string[] = [];
    if (editionNote) notes.push(editionNote);
    if (missing.length > 0) {
      notes.push(`Missing verse text for ${missing.join(', ')}`);
    }

    return {
      edition,
      reference,
      body: lines.join('\n\n'),
      found: true,
      note: notes.join(' ').trim(),
    };
  }

  private previewChapter(
    book: string,
    chapter: number,
    verses: Record<string, string>,
    edition: string,
    reference: string,
    editionNote: string
  ): BiblePreview {
    const chapterVerses: Array<[number, string]> = [];
    const needle = book.toLowerCase();
    for (const [key, text] of Object.entries(verses)) {
      const m = CHAPTER_KEY_RE.exec(key);
      if (!m || !m.groups) continue;
      if (parseInt(m.groups.chapter, 10) !== chapter) continue;
      const keyBook = m.groups.book.toLowerCase();
      if (keyBook !== needle && !(needle === 'psalm' && keyBook === 'psalms')) {
        continue;
      }
      chapterVerses.push([parseInt(m.groups.verse, 10), text]);
    }

    if (chapterVerses.length === 0) {
      return {
        edition,
        reference,
        body: `No local text was found for ${reference} in ${edition}.`,
        found: false,
        note: editionNote || 'Preview unavailable',
      };
    }

    chapterVerses.sort((a, b) => a[0] - b[0]);
    const previewLimit = 10;
    const lines = chapterVerses
      .slice(0, previewLimit)
      .map(([v, text]) => `${v}  ${cleanVerseText(text)}`);

    const notes: string[] = [];
    if (editionNote) notes.push(editionNote);
    if (chapterVerses.length > previewLimit) {
      notes.push(`Chapter preview limited to the first ${previewLimit} verses.`);
    }

    return {
      edition,
      reference,
      body: lines.join('\n\n'),
      found: true,
      note: notes.join(' ').trim(),
    };
  }

  private findMatchingBookKey(
    book: string,
    chapter: number,
    verse: number,
    verses: Record<string, string>
  ): string {
    if (verses[`${book} ${chapter}:${verse}`]) return book;
    if (book.toLowerCase() === 'psalm' && verses[`Psalms ${chapter}:${verse}`]) return 'Psalms';
    if (book.toLowerCase() === 'song of songs' && verses[`Song of Solomon ${chapter}:${verse}`]) {
      return 'Song of Solomon';
    }
    return book;
  }
}

export const biblePreviewLibrary = new BiblePreviewLibrary();
