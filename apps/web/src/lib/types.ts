import type { CefrLevel, Preset, Progress, ReviewCard, WordBook } from "@boekenwurm/engine";
import type { PageReaderChoice } from "./pagereader.ts";
import type { MeaningSource } from "./lookuporder.ts";
import type { Token, VerdictKind } from "./text.ts";

/** "sample" is in the database enum from the playtest era; the app no longer creates it. */
export type BookSource = "sample" | "epub" | "pdf" | "photo";
export type BookStatus = "processing" | "ready" | "failed" | "archived";
export type ReadMode = "original" | "match";

/** A book as the device keeps it. Field names follow the `books` table; times are milliseconds. */
export interface Book {
  id: string;
  source: BookSource;
  title: string;
  author: string | null;
  isbn: string | null;
  level: CefrLevel | null;
  levelSource: "reader" | "graded" | null;
  /**
   * A level Claude graded the book at, from before grading was removed (2026-11-27); kept for books graded then.
   * New books have none.
   */
  scan: { level?: string; wordMatch?: number | null; withinReach?: number; grammar?: string[]; verdict?: VerdictKind; note?: string } | null;
  status: BookStatus;
  /** Last printed page of the book (progress runs firstPage..pageCount). */
  pageCount: number | null;
  /** First printed page the reader reads: after the title pages and, if they choose, the prologue. Default 1. */
  firstPage?: number;
  /** Printed page numbers finished (photographed books). */
  pagesRead: number[];
  /** Where the reader is, how they read it, and when they last opened it (for "Continue reading"). */
  position: { ord: number; mode: ReadMode; at?: number };
  paragraphCount: number;
  /** Storage path of the cover once uploaded: covers/{user_id}/{book_id}.jpg */
  coverPath: string | null;
  /** The cover image is in the device store under `cover:{id}`. */
  hasCover: boolean;
  createdAt: number;
  updatedAt: number;
  /** Changed on this device since the last sync. */
  dirty: boolean;
  /** Paragraphs are on the server (false: still to upload). */
  textSynced: boolean;
  /** Paragraphs live on the server only; fetched when the book is opened. */
  textRemote: boolean;
  /** Last photographed seq, so new photos continue the order. */
  nextSeq: number;
}

export interface Paragraph {
  text: string;
  tokens: Token[];
  countable: number;
  pageNumber: number | null;
}

export interface BookText {
  bookId: string;
  paragraphs: Paragraph[];
}

export interface Settings {
  preset: Preset;
  defPref: "en" | "nl";
  /**
   * Claude models (Claude access only: the owner's admin account for now): words in their sentence, pages, and books
   * in English for the flip (lib/english.ts).
   */
  models: { words: string; vision: string; english: string };
  /** Claude access: explain every tapped word in its sentence (on unless turned off; lib/lookuporder.ts). */
  explainWords?: boolean;
  /** Claude access: where a word the dictionary doesn't know is looked up first (Google by default). */
  meaningsFirst?: MeaningSource;
  /** Who reads photographed pages: Google by default; Claude only for the admin account with a key (lib/pagereader.ts). */
  pageReader?: PageReaderChoice;
  /** Colour-coded text: words coloured by how often they were revealed in the last 14 days. Off by default. */
  colorText?: boolean;
  /** Cards in a review set, 20–50 (30 by default). */
  reviewSetSize?: number;
  /** Unlimited lookup mode is on (once unlocked by a Bronze badge): no fouten, a quarter of the XP. */
  unlimitedMode?: boolean;
  /** The 5,000 most common Dutch words are on the reader's word lists (Words tab). */
  commonWords?: boolean;
  /** The reader's language for the app and for meanings (lib/i18n.ts); English by default. */
  language?: "en" | "uk" | "ar";
  /** Font pairing (lib/fonts.ts); Literata + Atkinson Hyperlegible Next by default. */
  font?: "literata" | "source" | "newsreader";
  /** The reader's answer to using LanguageTool in the diary, and when (lib/consent.ts). Absent: not asked yet. */
  languageTool?: { allowed: boolean; at: number };
  /** Reading text size; Medium by default. */
  textSize?: "small" | "medium" | "large";
  /** A daily reading goal in pages (engine goal.ts): Home shows progress, and Boekenwurm says when it's reached. */
  readingGoal?: { pages: number; atLevel: boolean; dayStartHour: number };
}

export const DEFAULT_SETTINGS: Settings = {
  preset: "standard",
  defPref: "en",
  models: { words: "claude-sonnet-5-5", vision: "claude-sonnet-5-5", english: "claude-sonnet-5-5" },
};

export interface Profile {
  displayName: string | null;
  settings: Settings;
  progress: Progress;
  updatedAt: number;
  dirty: boolean;
  /** The reader chose a starting level on first run. */
  onboarded: boolean;
}

/** Word counts not yet added on the server (word_stats is merged by adding, never overwritten). */
export interface WordDelta {
  reveals: number;
  encounters: number;
  lastRevealed: number | null;
  example: string | null;
  /** Reveal times not yet sent (for the colour-coded text, migration 0007). */
  recent?: number[];
  /** Paragraphs read without tapping the word, not yet sent (word lists, migration 0009). */
  untapped?: number;
}

/**
 * A meaning shown on a tapped word or a flashcard: from the reader's word list, the open dictionary, Google Translate,
 * a compound, Claude (in a sentence, for readers with Claude access), or the reader.
 */
export interface Meaning {
  en: string | null;
  nl: string | null;
  article?: string | null;
  from: "list" | "dictionary" | "translation" | "compound" | "claude" | "manual";
  /** The word as it was tapped, for meanings the reader's account keeps (word_meanings). */
  word?: string;
  /** A Google translation another reader's lookup already found (the shared store, migration 0006). */
  shared?: boolean;
}

/** A flashcard on the device: the engine's review card (pool, check-back) plus sync bookkeeping. */
export interface CardState extends ReviewCard {
  updatedAt: number;
  dirty: boolean;
}

export interface SessionRow {
  id: string;
  book_id: string | null;
  started_at: string;
  ended_at: string;
  preset: string;
  level: CefrLevel;
  paragraphs: number;
  best_streak: number;
  token_earned: boolean;
  ended_by: "strike" | "end_of_book" | "left";
  results: unknown[];
  /** Active reading time (engine activity.ts), the level of the text read and the reader's rank, for connected apps (migration 0013). PRELAUNCH-REMOVE. */
  active_seconds?: number;
  text_level?: CefrLevel | null;
  reader_rank?: string | null;
}

/** A reader's own imported word list (e.g. from their textbook). Kept on the device. */
/** Where a word list came from (shown on its card in the Words tab). */
export type WordListSource = "textbook" | "paste" | "text" | "csv" | "excel" | "anki";

/** A word list the reader imported. It stays on this device: it may be from a book or course they bought. */
export interface WordList {
  /** Lists saved before the Words tab have no id; they are the textbook list. */
  id?: string;
  name: string;
  source?: WordListSource;
  added?: number;
  /** Base form (lower case) -> meaning and article, in the list's own order. */
  entries: Record<string, { gloss: string | null; article: string | null; chapter: number | null }>;
}

export type { CefrLevel, Progress, WordBook };
