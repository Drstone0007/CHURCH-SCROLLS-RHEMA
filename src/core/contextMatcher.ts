// Port of core/context_matcher.py — TF-IDF keyword retrieval over local KJV canon.

import { formatReference, type VerseMatch } from './bibleDetector';
import { cleanVerseText } from './biblePreview';

const VERSE_KEY_RE = /^(?<book>.+?)\s+(?<chapter>\d+):(?<verse>\d+)$/;
const TOKEN_RE = /[a-zA-Z']+/g;
const STOPWORDS = new Set([
  'the', 'and', 'that', 'with', 'from', 'this', 'there', 'their', 'them',
  'they', 'were', 'have', 'your', 'about', 'into', 'when', 'what', 'which',
  'would', 'could', 'should', 'shall', 'unto', 'than', 'then', 'because',
  'while', 'where', 'here', 'been', 'being', 'also', 'only', 'very', 'much',
  'more', 'most', 'some', 'such', 'each', 'many', 'over', 'under', 'upon',
  'through', 'ours', 'ourselves', 'yourself', 'yourselves', 'his', 'hers',
  'theirs', 'our', 'yours', 'its', 'for', 'are', 'was', 'but', 'not', 'you',
  'all', 'any', 'can', 'had', 'has', 'her', 'him', 'how', 'let', 'may', 'off',
  'one', 'out', 'she', 'too', 'use', 'who', 'why', 'will', 'said', 'says', 'say',
]);

export interface PassageSuggestion {
  reference: string;
  text: string;
  score: number;
  scorePercent: number;
  method: 'keyword' | 'llm';
  verseMatch: VerseMatch;
}

interface PassageCandidate {
  reference: string;
  text: string;
  verseMatch: VerseMatch;
}

export class ContextPassageMatcher {
  static readonly MIN_QUERY_TOKENS = 4;
  static readonly TOP_K = 12;
  static readonly MIN_SCORE = 0.18;
  static readonly MIN_MARGIN = 0.015;

  private ready = false;
  private candidates: PassageCandidate[] = [];
  private idf = new Map<string, number>();
  private invertedIndex = new Map<string, Array<[number, number]>>();
  private docNorms: number[] = [];

  get isReady(): boolean {
    return this.ready;
  }

  buildIndex(verses: Record<string, string>): void {
    if (this.ready) return;

    const chapters = new Map<string, Array<[number, string, string, number]>>();
    for (const [key, rawText] of Object.entries(verses)) {
      const m = VERSE_KEY_RE.exec(key);
      if (!m || !m.groups) continue;
      const book = m.groups.book;
      const chapter = parseInt(m.groups.chapter, 10);
      const verse = parseInt(m.groups.verse, 10);
      const groupKey = `${book}::${chapter}`;
      let list = chapters.get(groupKey);
      if (!list) {
        list = [];
        chapters.set(groupKey, list);
      }
      list.push([verse, cleanVerseText(rawText), book, chapter]);
    }

    // Build single-verse candidates for fast browser indexing and memory footprint
    const candidates: PassageCandidate[] = [];
    for (const chapterVerses of chapters.values()) {
      chapterVerses.sort((a, b) => a[0] - b[0]);
      for (const [verseNum, text, book, chapter] of chapterVerses) {
        if (!text) continue;
        const reference = formatReference(book, chapter, verseNum, null);
        candidates.push({
          reference,
          text,
          verseMatch: {
            rawText: text.slice(0, 200),
            book,
            chapter,
            verseStart: verseNum,
            verseEnd: null,
            startPos: 0,
            endPos: 0,
            confidence: 0,
            reference,
          },
        });
      }
    }

    const docTokens: Array<Map<string, number>> = new Array(candidates.length);
    const df = new Map<string, number>();

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      const tokens = this.tokenize(`${c.reference} ${c.text}`);
      const counts = new Map<string, number>();
      for (const t of tokens) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
      docTokens[i] = counts;
      for (const t of counts.keys()) {
        df.set(t, (df.get(t) ?? 0) + 1);
      }
    }

    const totalDocs = candidates.length || 1;
    const idf = new Map<string, number>();
    for (const [token, freq] of df.entries()) {
      idf.set(token, Math.log((totalDocs + 1) / (freq + 1)) + 1.0);
    }

    const invertedIndex = new Map<string, Array<[number, number]>>();
    const docNorms: number[] = new Array(candidates.length);

    for (let docId = 0; docId < docTokens.length; docId++) {
      const counts = docTokens[docId];
      let sqSum = 0;
      for (const [token, tf] of counts.entries()) {
        const weight = (1.0 + Math.log(tf)) * (idf.get(token) ?? 0);
        sqSum += weight * weight;
        let postings = invertedIndex.get(token);
        if (!postings) {
          postings = [];
          invertedIndex.set(token, postings);
        }
        postings.push([docId, weight]);
      }
      docNorms[docId] = Math.sqrt(sqSum) || 1.0;
    }

    this.candidates = candidates;
    this.idf = idf;
    this.invertedIndex = invertedIndex;
    this.docNorms = docNorms;
    this.ready = true;
  }

  suggest(contextText: string, excludeReferences: Set<string> = new Set()): PassageSuggestion | null {
    if (!this.ready) return null;

    const queryTokens = this.tokenize(contextText);
    if (queryTokens.length < ContextPassageMatcher.MIN_QUERY_TOKENS) {
      return null;
    }

    const queryCounts = new Map<string, number>();
    for (const t of queryTokens) {
      queryCounts.set(t, (queryCounts.get(t) ?? 0) + 1);
    }

    const scores = new Map<number, number>();
    let querySqSum = 0;

    for (const [token, tf] of queryCounts.entries()) {
      const tokenIdf = this.idf.get(token) ?? 0;
      if (tokenIdf <= 0) continue;
      const qWeight = (1.0 + Math.log(tf)) * tokenIdf;
      querySqSum += qWeight * qWeight;
      const postings = this.invertedIndex.get(token);
      if (!postings) continue;
      for (let i = 0; i < postings.length; i++) {
        const [docId, docWeight] = postings[i];
        scores.set(docId, (scores.get(docId) ?? 0) + qWeight * docWeight);
      }
    }

    const queryNorm = Math.sqrt(querySqSum) || 1.0;
    const ranked: Array<{ score: number; candidate: PassageCandidate }> = [];

    for (const [docId, dot] of scores.entries()) {
      const candidate = this.candidates[docId];
      if (excludeReferences.has(candidate.reference)) continue;
      const score = dot / (queryNorm * this.docNorms[docId]);
      ranked.push({ score, candidate });
    }

    if (ranked.length === 0) return null;
    ranked.sort((a, b) => b.score - a.score);

    const best = ranked[0];
    if (best.score < ContextPassageMatcher.MIN_SCORE) return null;
    if (ranked.length > 1 && best.score < ranked[1].score + ContextPassageMatcher.MIN_MARGIN) {
      return null;
    }

    const clamped = Math.max(0, Math.min(best.score, 0.99));
    return {
      reference: best.candidate.reference,
      text: best.candidate.text,
      score: clamped,
      scorePercent: Math.round(clamped * 100),
      method: 'keyword',
      verseMatch: best.candidate.verseMatch,
    };
  }

  private tokenize(text: string): string[] {
    const tokens: string[] = [];
    const matches = text.toLowerCase().match(TOKEN_RE);
    if (!matches) return tokens;
    for (const tok of matches) {
      if (tok.length < 3 || STOPWORDS.has(tok)) continue;
      tokens.push(tok);
    }
    return tokens;
  }
}

export const contextMatcher = new ContextPassageMatcher();
