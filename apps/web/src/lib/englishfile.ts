/**
 * An English translation file for a book (format "boekenwurm-english", version 1): pairs of a Dutch paragraph and its
 * English, in the book's order. No I/O, so the matching rule is tested in Node (test/englishfile.test.ts).
 *
 * The book's own paragraphs decide: each is matched to the file by its letters (spaces, punctuation and case ignored),
 * so a file made from the same book matches even where the import joined short paragraphs (paragraphs.ts) or cleaned
 * the spacing. A paragraph the file doesn't have simply has no English.
 */
export interface EnglishFile {
  format: "boekenwurm-english";
  version: 1;
  title?: string;
  paragraphs: { nl: string; en: string }[];
}

export function readEnglishFile(json: string): EnglishFile {
  let f: unknown;
  try {
    f = JSON.parse(json);
  } catch {
    throw new Error("This isn't an English translation file (it isn't JSON).");
  }
  const o = f as Partial<EnglishFile>;
  if (o?.format !== "boekenwurm-english" || o.version !== 1 || !Array.isArray(o.paragraphs))
    throw new Error("This isn't a Boekenwurm English translation file.");
  const paragraphs = o.paragraphs.filter((p) => p && typeof p.nl === "string" && typeof p.en === "string" && p.en.trim());
  if (!paragraphs.length) throw new Error("The file has no translated paragraphs.");
  return { format: "boekenwurm-english", version: 1, title: o.title, paragraphs };
}

const letters = (s: string) => (s.normalize("NFC").match(/[\p{L}\p{N}]/gu) ?? []).join("").toLowerCase();

/** At most this many of the file's paragraphs make one of the book's (short ones joined on import). */
const MAX_JOIN = 4;

/** The English for each of the book's paragraphs, by index; paragraphs the file doesn't cover are left out. */
export function matchEnglish(book: string[], file: EnglishFile): Map<number, string> {
  const nl = file.paragraphs.map((p) => letters(p.nl));
  const single = new Map<string, number>();
  nl.forEach((l, j) => single.has(l) || single.set(l, j));
  const out = new Map<number, string>();
  let j = 0;
  for (let i = 0; i < book.length; i++) {
    const want = letters(book[i]);
    if (!want) continue;
    let hit = -1;
    let n = 0;
    // In order first: this paragraph, or it and the next few joined.
    for (let k = 1; k <= MAX_JOIN && j + k <= nl.length; k++) {
      const joined = nl.slice(j, j + k).join("");
      if (joined === want) {
        hit = j;
        n = k;
        break;
      }
      if (!want.startsWith(joined)) break;
    }
    // Otherwise anywhere in the file (the file skipped or reordered something).
    if (hit < 0 && single.has(want)) {
      hit = single.get(want)!;
      n = 1;
    }
    if (hit < 0) continue;
    out.set(i, file.paragraphs.slice(hit, hit + n).map((p) => p.en.trim()).join(" "));
    j = hit + n;
  }
  return out;
}
