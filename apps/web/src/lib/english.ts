/**
 * Books in English, for the flip to English in the reader. The owner's admin account only, for now (DESIGN.md,
 * 2026-12-13): the flip needs English for the paragraph, made by Claude with her own key (in batches, ahead of where
 * she reads, or the whole book at once) or brought in from a translation file (lib/englishfile.ts).
 *
 * English stays on this device: kept per book under "english:<book id>", never synced or exported, and deleted with
 * the book. Only the book's paragraphs (with the two before each batch, for context) go to Anthropic.
 */
import * as AI from "@boekenwurm/ai";
import { AiError, claude, hasKey } from "./claude.ts";
import { db } from "./db.ts";
import { matchEnglish, readEnglishFile } from "./englishfile.ts";
import { ADMIN, hasFeature } from "./features.ts";
import { getState } from "./store.ts";
import type { Book, BookText } from "./types.ts";

export interface BookEnglish {
  /** English by paragraph index. */
  paragraphs: Record<number, string>;
  updatedAt: number;
}

const KEY = (bookId: string) => `english:${bookId}`;
const books = new Map<string, BookEnglish>();
const listeners = new Set<() => void>();

/** Called whenever a book's English or a translation job changes. */
export function onEnglishChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
const changed = () => listeners.forEach((fn) => fn());

/** The flip is for the owner's account. */
export const englishAllowed = (): boolean => hasFeature(ADMIN);
/** Claude can make English: her account with her key on this device. */
export const canTranslate = (): boolean => englishAllowed() && hasKey();
export const englishModel = (): string => getState().profile.settings.models.english;

export async function loadEnglish(bookId: string): Promise<BookEnglish> {
  const have = books.get(bookId);
  if (have) return have;
  const saved = (await db.get<BookEnglish>("kv", KEY(bookId))) ?? { paragraphs: {}, updatedAt: 0 };
  books.set(bookId, saved);
  return saved;
}

/** The English of one paragraph, if this device has it (after loadEnglish). */
export const englishOf = (bookId: string, ord: number): string | null => books.get(bookId)?.paragraphs[ord] ?? null;

/** How many of the book's paragraphs have English (after loadEnglish). */
export const englishCount = (bookId: string): number => Object.keys(books.get(bookId)?.paragraphs ?? {}).length;

async function keep(bookId: string, add: Record<number, string>): Promise<void> {
  const e = await loadEnglish(bookId);
  const next = { paragraphs: { ...e.paragraphs, ...add }, updatedAt: Date.now() };
  books.set(bookId, next);
  await db.put("kv", next, KEY(bookId));
  changed();
}

export async function deleteEnglish(bookId: string): Promise<void> {
  books.delete(bookId);
  await db.del("kv", KEY(bookId));
  changed();
}

/**
 * Translates paragraphs [from, from + count) and keeps them. A reply that fails the checks (packages/ai english.ts)
 * is tried again in two halves, down to single paragraphs; a refused key or a lost connection stops at once.
 */
async function translateRange(book: Book, text: BookText, from: number, count: number, signal?: AbortSignal): Promise<void> {
  const nl = text.paragraphs.slice(from, from + count).map((p) => p.text);
  const e = await loadEnglish(book.id);
  const before: AI.EnglishContext["before"] = [];
  for (let i = Math.max(0, from - 2); i < from; i++) before.push({ nl: text.paragraphs[i].text, en: e.paragraphs[i] ?? null });
  try {
    const prompt = AI.englishPrompt(nl, { title: book.title, author: book.author, before });
    const en = AI.parseEnglish(await claude(prompt, englishModel(), signal), nl);
    await keep(book.id, Object.fromEntries(en.map((t, i) => [from + i, t])));
  } catch (err) {
    if (err instanceof AiError || signal?.aborted || count === 1) throw err;
    const half = Math.ceil(count / 2);
    await translateRange(book, text, from, half, signal);
    await translateRange(book, text, from + half, count - half, signal);
  }
}

/** The next run of paragraphs without English from `from` on, cut to one batch: [first, count], or null if none. */
function nextGap(text: BookText, e: BookEnglish, from: number): [number, number] | null {
  let start = from;
  while (start < text.paragraphs.length && e.paragraphs[start] != null) start++;
  if (start >= text.paragraphs.length) return null;
  let end = start;
  while (end < text.paragraphs.length && e.paragraphs[end] == null) end++;
  const [first] = AI.planBatches(text.paragraphs.slice(0, end).map((p) => p.text), start);
  return first;
}

const pending = new Map<string, Promise<void>>();

/**
 * English for the paragraph at `ord`: what this device has, or one batch from there translated now (so the next
 * pages are ready too).
 */
export async function ensureEnglish(book: Book, text: BookText, ord: number): Promise<string | null> {
  const e = await loadEnglish(book.id);
  if (e.paragraphs[ord] != null) return e.paragraphs[ord];
  if (!canTranslate()) return null;
  const k = `${book.id}:${ord}`;
  if (!pending.has(k)) {
    const gap = nextGap(text, e, ord);
    const job = gap ? translateRange(book, text, gap[0], gap[1]) : Promise.resolve();
    pending.set(k, job.finally(() => pending.delete(k)));
  }
  await pending.get(k);
  return englishOf(book.id, ord);
}

/** A whole-book translation running on this device: how far it is, or why it stopped. */
export interface EnglishJob {
  running: boolean;
  done: number;
  total: number;
  error: string | null;
}
const jobs = new Map<string, EnglishJob & { stop: AbortController }>();
export const englishJob = (bookId: string): EnglishJob | null => jobs.get(bookId) ?? null;

/** Translates every paragraph that has no English yet, one batch at a time; it keeps going while the app is open. */
export async function translateBook(book: Book, text: BookText): Promise<void> {
  if (jobs.get(book.id)?.running || !canTranslate()) return;
  const stop = new AbortController();
  const job = { running: true, done: englishCount(book.id), total: text.paragraphs.length, error: null as string | null, stop };
  jobs.set(book.id, job);
  changed();
  try {
    let at = 0;
    for (;;) {
      const gap = nextGap(text, await loadEnglish(book.id), at);
      if (!gap) break;
      await translateRange(book, text, gap[0], gap[1], stop.signal);
      at = gap[0] + gap[1];
      job.done = englishCount(book.id);
      changed();
    }
  } catch (err) {
    job.error = stop.signal.aborted ? null : err instanceof Error ? err.message : "Claude couldn't translate this part.";
  }
  job.running = false;
  job.done = englishCount(book.id);
  changed();
}

export function stopTranslating(bookId: string): void {
  jobs.get(bookId)?.stop.abort();
}

/** What translating the rest of the book costs, about, in dollars (null for a model without a known price). */
export function costOfRest(text: BookText, bookId: string): number | null {
  const e = books.get(bookId)?.paragraphs ?? {};
  const words = text.paragraphs.reduce((n, p, i) => n + (e[i] == null ? AI.wordsIn(p.text) : 0), 0);
  return AI.englishCost(words, englishModel());
}

/** Brings in a translation file; returns how many of the book's paragraphs it gave English for. */
export async function importEnglish(book: Book, text: BookText, json: string): Promise<number> {
  const found = matchEnglish(text.paragraphs.map((p) => p.text), readEnglishFile(json));
  if (!found.size) throw new Error("None of this file's paragraphs are in this book.");
  await keep(book.id, Object.fromEntries(found));
  return found.size;
}
