# Boekenwurm — design

A reading game for learners of Dutch. You read real Dutch, paragraph by paragraph. Tap a word you don't know and its
meaning appears; the word goes on your list. Turn the page, and the paragraph is judged: too many taps and the session
ends, showing which words you needed and how often you have needed them before, then flows straight into flashcards.

Two products share this design:

| | Boekenwurm web | Boekenwurm for Kobo (later) |
|---|---|---|
| For | practice on the go, the game, the stats | long, immersive reading on e-ink |
| Runs on | any browser; installable, works offline | KOReader on a Kobo (Lua plugin) |
| Status | **in development** | after the web app has settled the rules |

The rules live in one small, pure engine (`packages/engine`) so the Kobo plugin can port them line for line.

## Where the ideas come from

Boekenwurm grows out of Speurtocht.NL, a World of Warcraft addon that showed quest text in Dutch. What carried over:

- **The dictionary is part of the tool.** Lookups never need the network.
- **One tap reveals and saves**, together with the sentence it came from: that sentence is what makes a flashcard useful.
- **Names are not vocabulary.** A capitalised word that the book never writes in lowercase is a name; it doesn't count.
- **Difficulty is chosen, not stumbled into.** Content is matched to the reader's level.
- **Flashcards without busywork.** Words reach the flashcard app automatically.

What changed: everyday Dutch instead of a game's battle vocabulary, and content the reader controls instead of a
closed game.

## 1. Content

### Sources

1. **The reader's course textbook** (first, and central). The reader uploads or points to their own copy; it is never
   part of this repository. From it the app extracts the textbook's word list and maps each word to the chapter that
   first uses it. Telling the app "I'm at chapter 13" marks chapters 1–13 as probably known, so difficulty is right
   from the first session instead of after weeks of tapping. The chapter texts become the first graded paragraphs.
2. **The reader's own ebooks**, if they pass the import check below.
3. Later: openly licensed modern Dutch texts the app can offer itself.

### The import check

Metadata alone can't be trusted. In the owner's library of 32 EPUBs:

- every Project Gutenberg book carried its *ebook release* date (2005–2025) in `dc:date`, including texts written in
  1880–1927;
- Dutch novels were tagged with language `en`.

So the check reads the text itself, and uses the date only as supporting evidence:

1. **Language, per paragraph.** Frequent function words separate Dutch from English and German. Paragraphs of fewer
   than 8 words (headings, captions) are skipped. *Mixed* paragraphs — a Dutch line with its English translation, common
   in learner books — are dropped, because the translation would give the answer away.
2. **Spelling.** Pre-reform Dutch (before 1947/1955) writes *zoo, oogen, groote, menschen, tusschen*. The check counts
   such markers per 10,000 Dutch words. On the owner's library modern books scored 0–4.3 and every old book 24 or more
   (most above 120): ≤ 5 is modern, ≤ 15 borderline, above that old.
3. **Date.** For Gutenberg texts `dc:date` is ignored and the title page is read; otherwise `dc:date` is used but
   labelled as possibly the edition date. A pre-1955 date turns a borderline spelling score into a warning, and adds a
   note to modern-spelling books ("a modernised edition?"). It never rejects a book on its own.

| Verdict | Meaning | Reader sees |
|---|---|---|
| `accept` | modern Dutch | the book is added |
| `accept_partial` | a learner book, under 60% Dutch | "N Dutch passages can be used" |
| `warn_borderline` | a few old forms | added after confirming |
| `reject_old_spelling` | pre-reform spelling | "This book uses spelling from before 1955" (+ modernised edition, below) |
| `reject_not_dutch` | under 5 usable Dutch paragraphs | "No Dutch text found" |

Result on the owner's library: 4 of 32 books usable (2 novels, 2 learner books); all 26 Gutenberg books rejected for
old spelling, which a date check alone would have let through.

### Old books: a modernised edition (planned)

Much of the old-to-new change is mechanical (*zoo→zo, oogen→ogen, menschen→mensen, -sch→-s, eene→een*). A rule list
handles the bulk, an AI pass handles the rest, and the result is re-checked with the same spelling score. The edition is
labelled "modernised by Boekenwurm" and kept with the reader's own copy.

### Familiar rewording (planned)

For a paragraph that is too hard, the app can offer a version reworded with words the reader has shown they know
(met often, rarely revealed). An AI model rewrites it; the app then measures the share of known words and rejects
rewrites that don't improve it or that change the meaning. The original is always one tap away. Rewrites run on the
reader's own content only and are never shared between readers.

### Your own books at your level

**On upload, the reader sets the book's level.** After the import check, Boekenwurm computes locally how many of the
book's words the reader already knows (word list plus words met often and rarely revealed) and suggests a level from
it; the reader chooses. Books are read in the original: there is no automatic grading, no rewriting to the reader's
level (both used Claude, and were removed on 2026-11-27; see Decided). Books graded before then keep their grade,
shown as "Graded about B1".

**Words in their sentence (Claude access).** A tapped word shows its dictionary meaning at once, then what it means in
this sentence: the real base form (*belt … op → opbellen*), the meaning here, a simple Dutch explanation at the
reader's level, and a note for idioms or separable verbs. Only the word and its sentence are sent; explanations are
cached on the device. For a word the dictionary doesn't know, Claude comes after Google Translate and compound parts,
or before them by choice.

**Claude for page structure only (owner's account, testing).** Google Cloud Vision reads photographed and scanned pages
for access-code holders. On the admin account, with the owner's own Claude key on her device, she can choose who reads
pages (`apps/web/src/lib/pagereader.ts`):

- **Google** (the default, and the only choice for everyone else).
- **Google, with Claude for the paragraphs:** Google reads the words; Claude, looking at the photo, says where the
  printed paragraphs start and end, which blocks are running heads or chapter numbers, the page number, and how the
  page joins its neighbours. Claude can't change the text: its paragraphs must match Google's letter for letter, with
  only whole blocks left out, and the text kept is Google's (`packages/ai/src/structure.ts`). Otherwise, or if Claude
  can't be reached, the page keeps Google's own layout and says so.
- **Claude instead of Google:** Claude reads the page from the photo; Google's daily pages aren't used.

The page calls Anthropic directly from the owner's browser with her key (the `anthropic-dangerous-direct-browser-access`
header); the key stays in that browser and is never synced. Boekenwurm has no key of its own.

### Claude as a paid tier (open question, costs checked 2026-11-27)

Today Claude runs on the owner's own key. If it becomes part of a paid tier, Boekenwurm would hold the key in an Edge
Function (like Google's) and count every use against the reader, which CLAUDE.md forbids until the owner decides.
Costs per use, from list prices (Claude Haiku 5.5 $0.10 / $0.50 and Sonnet 5.5 $2 / $10 per million input / output
tokens; Cloud Vision document text $1.50 per 1,000 pages after 1,000 free a month; Cloud Translation $20 per million
characters after 500,000 free a month):

| Use | Tokens (about) | Haiku 5.5 | Sonnet 5.5 | Google |
|---|---|---|---|---|
| A word in its sentence | 300 in, 80 out | $0.00007 | $0.0014 | Translate, one word (~8 characters): $0.00016 |
| A page read by Claude | 1,900 in (photo ~1,600), 650 out | $0.0005 | $0.010 | Vision: $0.0015 |
| Google + Claude for the paragraphs | 2,550 in, 650 out | $0.0006 + Vision | $0.0116 + Vision | |

Per reader per month, with today's daily limits (20 pages, 200 words) as the worst case:

| Reader | Words explained | Pages | Haiku (Claude first, Google + Claude pages) | Sonnet, same |
|---|---|---|---|---|
| Typical: 5 pages a day read, 100 photographed | 1,500 | 100 | about $0.32 | about $3.40 |
| At every daily limit | 6,000 | 600 | about $1.70 | about $16.30 |

So a tier is only safe on Haiku (or with Sonnet behind a tight monthly budget), and with Haiku, Claude first is
cheaper than Google Translate past Google's free characters. Haiku's Dutch page reading still has to be compared with
Sonnet's on the owner's own pages before deciding.

## 2. The reading challenge

### Tapping

- A tap reveals the meaning and records a **reveal**. Tapping the same word again in the same paragraph reads the
  definition again; it is not a second mistake.
- A reveal can be undone within 5 seconds (a mis-tap on a phone).
- Names and numbers are never counted.
- **A tap counts only when a meaning is found.** The open dictionary, the reader's own word list, or a meaning the
  reader already has saved answers at once. A word none of them knows is looked up: Google Translate (signed-in readers, up to 200 words
  per reader per day), then the word split into two dictionary words (a compound: *fietsenstalling* = *fiets* +
  *stalling*). Every meaning found is saved for that reader, so a word is looked up
  only once. Past the daily 200, the reader can look the word up and type its meaning, or wait until
  midnight; a typed meaning is saved and counts like any other. The tap becomes a strike and a word
  to study once a meaning arrives. If none is found (a translation that only hands the word back doesn't count), the
  tap is free: no strike, nothing to study, and the reader is told so. Offline, an unknown word can't be looked up,
  so its tap is free too.
- Reveals are keyed on the base form, so *liep, loopt* and *gelopen* all count for *lopen* (see "Base forms" below).

### Base forms

Two layers find the base form of a word, and give the same answers in the browser and on the server
(`packages/dutch`, `services/ingest/boekenwurm_ingest/lemma.py`, one shared test file `data/nl/lemma-cases.json`):

1. **Rules, everywhere.** A table of 135 common irregular verbs (409 forms, `data/nl/irregular-verbs.json`) plus
   compounds with inseparable (*verkocht → verkopen*) and separable prefixes (*opgestaan → opstaan*). Then the regular
   inflections: verb endings, plurals, adjective *-e*, comparatives, diminutives, with the spelling changes undone
   (*huizen → huis, bomen → boom, leest → lezen, zit → zitten*). Rules over-generate, so a regular form is only accepted
   when the reader's word list or dictionary knows the result.
2. **spaCy, on the server.** At import, spaCy's Dutch model reads whole sentences. Besides better base forms, it joins
   separable verbs that are split up in a sentence: in *Ze belt haar moeder op*, both *belt* and *op* become *opbellen*.
   Used automatically when spaCy and a Dutch model are installed; otherwise the rules.

Measured on the owner's books with the textbook word list, the rules raise the share of words that match the list from
71% to 89% (*a modern novel*), 68% to 85% (a translated novel) and 59% to 76% (a learner book's Dutch passages).

### The checkpoint at every page turn

Each paragraph has an allowance of **fouten**: words the reader may reveal for free. The reveal after them ends the
session at the page turn: with 3 fouten, the 4th reveal fails the paragraph. The number shown ("1 of 3 fouten") is
always the number of free reveals. The allowance is the larger of

- the **percentage allowance**: ⌊percent × countable words⌋ fouten (25% of 40 words: 10 free, the 11th reveal fails), and
- the **strike minimum**: 3 strikes, so short paragraphs (where 25% of 8 words rounds to 2) stay fair.

While reading, the reader sees "x of y fouten"; once all are used, a warning says the next reveal will end the run.

Presets, adjustable under advanced settings:

| Preset | Base percentage |
|---|---|
| Strict | 10% |
| Standard | 25% |
| Relaxed | 35% |

**Streaks.** Two passed paragraphs in a row start a streak, shown to the reader. From the third paragraph on, every
paragraph tightens the allowance:

- the percentage drops by 3 points per paragraph, to a floor of 5%;
- the strike minimum drops by 1 per paragraph, long or short, to a floor of 1 (one reveal is always free; the 2nd ends the run).

| Paragraph | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9+ |
|---|---|---|---|---|---|---|---|---|---|
| Standard % | 25 | 25 | 22 | 19 | 16 | 13 | 10 | 7 | 5 |
| Strict % | 10 | 10 | 7 | 5 | 5 | 5 | 5 | 5 | 5 |
| Strike minimum | 3 | 3 | 2 | 1 | 1 | 1 | 1 | 1 | 1 |

Relaxed reaches 5% on paragraph 12.

**Failure.** A reveal beyond the allowance ends the session at the page turn: "Your streak lasted N paragraphs." The next
session starts again from the base. (Advanced setting `failWhen: "reaches"` makes the last
fout end it instead: 3 fouten, the 3rd reveal fails.)

### Streak tokens and moving up a level

- A session whose streak reaches **10 paragraphs** earns a **streak token**, on the 10th paragraph, with a small
  celebration. One token per session however long the streak runs, and it is kept if the streak later breaks.
- **Three tokens from three separate sessions** at the same level bring up an offer: "Move up from A2 to B1?"
  - Yes: the level rises (A1 → A2 → B1 → B2 → C1 → C2) and a new count starts.
  - Not yet: the count also restarts, so the question comes back after three more tokens rather than every session.
- The level chooses which paragraphs are offered, and from B1 switches definitions to Dutch.
- At C2 tokens are still earned and kept on the profile, with no further offer.

### Level badges and titles

Every level reached comes with a badge and a title, shown on the profile and under the reader's name. The current
title is the one for the highest level reached.

| Level | Title | Meaning |
|---|---|---|
| A1 | Letterproever | Letter taster |
| A2 | Bladzijdeknabbelaar | Page nibbler |
| B1 | Hoofdstukvreter | Chapter eater |
| B2 | Boekenwurm | Bookworm |
| C1 | Bibliotheekbewoner | Library dweller |
| C2 | Woordmeester | Word master |

- The starting level's badge is given at once (an A1 reader starts with the A1 badge).
- Each accepted level-up earns that level's badge, with a celebration screen.
- Levels below the starting level, and levels skipped by changing the level by hand in settings, get their badges
  marked *placement*, so the profile shows which were earned in play.
- Badges are never taken away, even if the reader moves back down a level.
- Titles are placeholders until the visual design is done (`packages/engine/src/badges.ts`).

### Definitions: English or Dutch

- From B1 up, definitions are always in Dutch.
- During a streak, definitions are always in Dutch: part of the challenge.
- Otherwise the reader chooses (English by default).

Sources: the open dictionary built from English Wiktionary and wordfreq (English meanings, CC BY-SA, attributed in the
app; Dutch definitions come from the reader's own word list, or from Claude for readers with Claude access) and,
privately, the reader's own textbook word list.

### The reader's language (localization)

Many readers are newcomers to the Netherlands learning Dutch through a language other than English. **One setting**,
chosen on the welcome screen or in **Account → Settings → Localization**, sets the language of everything *around*
the Dutch: buttons, explanations, messages, the English glosses of the diary prompts and badge titles. Books, Dutch
words, the Dutch badge titles and the diary prompts themselves stay Dutch, and Dutch text stays left-to-right inside an
Arabic page.

- **English**, **Ukrainian** and **Arabic** (Modern Standard, right-to-left, Western digits as on the Dutch pages).
- Ukrainian and Arabic were drafted with AI and are marked as drafts in the app until a native speaker reviews them
  (docs/TRANSLATING.md); readers are invited to report anything unclear.
- Word **meanings are English for now** in every language, and the app says so. Meanings in the reader's language are
  the next stage: Wiktionary's translation tables pivoted through English at deploy time (free), then a tapped word's
  Google translation in the reader's language within the existing daily allowance.
- The first wave covers the screens a reader uses every day. Less-used screens (adding a book, photographing pages,
  importing a list, Claude, access codes, connection check, data export) are still English, and the app says so.

## 3. After the session

### Word statistics

Every word has two counters:

- **reveals**: how often it was tapped (once per paragraph at most);
- **encounters**: how often it appeared in a finished paragraph.

The **reveal rate** (reveals ÷ encounters) is the measure that matters. A word met 10 times and revealed 9 times is
*not sticking*; a word met 40 times and revealed 3 times is on its way. Words met in a paragraph and not tapped count as
quiet evidence they are known; that evidence also drives paragraph selection and familiar rewording.

### Study list → flashcards

The end-of-session screen lists every word revealed in the session, the ones revealed most often over time first, each
with its forms as they appeared and the sentence they came from. One button starts the recap: each of those words once,
rated **Hard**, **Medium** or **Easy** (red, amber, green), or **Skip** for a word not worth learning (a fantasy
name, a rare word). Skipped words never come up again unless the reader brings them back from Study.

Hard and Medium words wait in a review pool, Hard first. A review takes a set from the pool (20 to 50 cards, the
reader's choice, 30 by default) and repeats each card in the set, Hard after 3 cards and Medium after 6, until every
card has been rated Easy. Finishing a set earns the day's review reward. Easy takes a word out of the pool; it comes
back for a quick check after 3 days, then 1 week, 3 weeks and every 2 months, after the hard and medium cards, and
forgetting it then puts it back in the pool. This replaced FSRS scheduling (2026-11-14): Anki's minutes-and-days
intervals didn't suit a reading game, and a set that ends when you know every word does
(`packages/engine/src/review.ts`).

### Word lists

The **Words** tab follows the words the reader wants to learn as they read. A list is either the **common Dutch
words** (added in one tap: the open dictionary's 5,000 most frequent words, ranked by wordfreq, with progress shown
through the 500, 1,000, 2,000 and 5,000 most common) or a list the reader **imports**: pasted text, a .txt, .csv or
.tsv file, an Excel workbook (.xlsx), an Anki deck (.apkg), or wordlist.json from the textbook tool. The reader picks
the column with the Dutch words and the one with meanings, unticks rows they don't want, and names the list. Imported
lists stay on the device and are never shared: a deck or a course list is often someone else's work. No list is
written by AI.

Each word on a list is shown as one of:

- **not seen yet** in anything read: faded;
- **seen, never tapped**: a dotted outline, outside the colour scheme;
- **tapped**: green, amber or red, the worse of its taps in the last 14 days (the colour-coded text's rule) and its
  latest review rating (Easy green, Medium amber, Hard red);
- **learned** (✓): read in **10 or more paragraphs without a tap**, counted once per paragraph and never in unlimited
  lookup mode, and, if it was ever tapped, its flashcard **Easy for 2 weeks or more**.

How a day of reviews is shaped is described under "The day's reviews" below. Learning every word of the 500, 1,000, 2,000 and 5,000 most common words
earns the **Common words** badge's tiers. Until the reader has a list, Home and the Words tab ask for one. Rules:
`packages/engine/src/wordlist.ts`, `reviewOrder` in review.ts.

### The day's reviews

At most **90 cards are due in a day**; the rest of the pool waits for the days after (Home shows "N due today · M
more in your pool"). Each review set (30 by default) is made of:

1. the reader's **list words rated Hard or Medium**: up to **40%** of the set, or up to **80%** when they were
   read and tapped in the last **2 days** (those come first);
2. **new common words**, most common first and not yet learned: **5 per 30 cards**, at most 15 a day (only once the
   common-words list is added). A new word gets its card when it is first rated;
3. the rest of the pool in review order (Hard, Medium, Easy check-backs) to fill the set. Flagged list words past their
   share wait for the next set unless nothing else is left.

Only answers in review sets count towards the 90; a reading session's recap doesn't. Reaching 90 different words
reviewed in a day completes the **Daily Challenge**: **double the review reward** (600 XP, once a day), whether the
words came from finished sets or several partly finished ones. Finishing a whole set still earns its own 300 (the
first set of the day); a set left unfinished doesn't. Home shows the challenge's progress (x / 90) and, once done,
"Daily Challenge: Completed!" greyed out. These numbers are the owner's
and may change; they are not reader settings (`REVIEW_DAY` and `planSet` in `packages/engine/src/review.ts`).

### Diary

Study has two categories, **Review** and **Diary**. The diary has **20 prompts in Dutch** (packages/engine/src/diary.ts),
written for A2 learners; #13 and #15 are gentle versions that don't assume a job or a home country. A prompt comes up at
random from those not yet written; **Skip** brings another. A prompt's entry needs 25 words. **The week's first entry
earns 600 XP** (weeks run Monday to Sunday), **each further entry that week 30 XP**, any number a day, and each counts
towards the 20. **Writing all 20 earns a one-time 2,000 XP.** Until then, Home shows the **weekly diary challenge**, and
readers who turn it on get a phone notification on Sundays when the week's entry is still to write. After all 20,
**free writing** opens (anything, or any prompt again; 40 words) on the same weekly rewards. The **Diary badge**:
Bronze 5, Silver 10, Gold 15, Platinum 20 prompts.

Writing is helped, not done for the reader: the phone's autocorrect is off and its spellcheck on; **word
suggestions** come from the open dictionary on the device (the reader's own words first, de/het for nouns).
**Check my writing** sends the entry from the reader's device to **LanguageTool** (EU), and only then: mistakes are
marked in the text with an explanation and tap-to-fix suggestions, or kept as written. It needs the reader's
**consent**, asked on the first visit like a cookie notice, in the reader's language (the consent text is in the message catalogs; the choice is kept by
`lib/consent.ts`). Declining keeps the diary fully usable with no outside service: a short self-check guide
replaces the button. The choice can be changed in Account → Settings → About → Privacy (docs/PRIVACY.md).

**Diary entries are saved only on the reader's device** and never on Boekenwurm's servers: a diary can hold the most
personal things a reader writes (GDPR special-category data). The synced play record holds only which prompts were
written and on which days. Clearing the app's data erases entries; the data export includes them.

Export, for readers who keep their cards elsewhere:

- **Anki**: an `.apkg` deck download (works on every device), or direct sync through AnkiConnect on a desktop.
- **Other apps**: CSV / tab-separated export (Quizlet, Mochi, RemNote and most others import it).
- The Kobo version will write Anki-ready files that sync the same way.

### Look and feel

An e-reader at night with a bookworm living in it. The reading parts look like a book: headings in the reading
face, the page square at the spine with the next pages showing under it, a running head in small capitals and the
page count in old-style figures, covers with a page block along the fore-edge on a shelf. Settings are flat sections
divided by rules, like a reader's menus, not a stack of cards; only what to act on today (the book in hand, the Daily
Challenge, the weekly diary) is raised.

Two accents with two jobs: **lavender is reading and navigation**, **gold is the game** (XP, streaks, badges, the
Daily Challenge, whose cards carry a gold bookmark ribbon). Motion follows the same split. Reading moves calmly: a
meaning grows out of the tapped word, sheets slide up, a revealed word inks in. Only rewards bounce: XP, a badge or a
new rank arrive as a gold bookplate that springs up, stamps its "+N XP" and spills a few Dutch letters (ij, é, oe…);
the XP bar glints once as it fills. Every 20 new pages read in a book unlock a milestone: a gold disc pops in at the
top of the screen, a ring draws round it, and a banner opens out of it with the page count, the book and the XP. With reduced motion, everything simply fades.

## 4. Architecture

```
apps/playtest          the first reader: one page built from the packages (kept for reference; no longer hosted)
apps/web               React + Vite + TypeScript, installable PWA on Cloudflare Pages (see ARCHITECTURE.md)
packages/books         page stitching, progress through printed books, PDF text
packages/ai            level work: grading, matching, word-in-context prompts, parsing and checks
packages/engine        checkpoint, streaks, sessions, word statistics, tokens and levels — pure TypeScript
services/ingest        Python: import check, paragraphs, textbook extraction; spaCy lemmatisation next;
                       later .apkg export (genanki) and the modernised-edition pipeline
private/               the owner's books and textbook, and everything extracted from them — never committed
```

Why this split:

- **Language work in Python.** The best free Dutch NLP (spaCy's Dutch models for base forms and word types), the Anki
  deck library (genanki) and the PDF/EPUB tooling are all Python. Import happens once per book, so it runs on the server.
- **The game in TypeScript.** Tapping, timing and the checkpoint must be instant and work offline, so they run in the
  browser. The engine has no dependencies, so it can be tested on its own and ported to Lua for KOReader.
- **Hosting.** Supabase in its EU region for accounts, the database and file storage (GDPR-friendly from day one);
  the web app on a static host. Each reader's books and textbook live in private storage only they can read.
- **Swappable.** The engine and the ingest service talk through plain JSON (paragraphs with tokens, word statistics).
  If a part ever needs another language or framework, it can be rewritten behind the same JSON.

### Paragraph format (ingest → app)

```json
{ "id": "p00042", "text": "Op zaterdag gaat Sanne ...", "countable": 14,
  "tokens": [ { "t": "Op", "k": "word", "s": 0, "e": 2, "lemma": "op" },
              { "t": " ", "k": "punct", "s": 2, "e": 3 }, ... ] }
```

`k` is `word` (counts), `name`, `number` or `punct`; `s`/`e` are character offsets into `text`.

## 5. Private content

The textbook and the owner's books are copyrighted. They stay on the owner's machine or in the owner's private
storage. The repository holds only code, openly licensed data, and synthetic test material written for the tests.
`private/` and all book and document file types are gitignored. The textbook tool refuses to write inside the repo
anywhere except `private/`.

## 6. Milestones

1. ✅ Engine: checkpoint, streaks, sessions, word statistics, streak tokens, level-up offers and level badges. Import check.
   Private textbook extraction.
2. ✅ Base forms (rules everywhere, spaCy on the server); the open Wiktionary + wordfreq dictionary, whose form table
   gives the app base forms for irregular and regular words alike. Next: chapter reading
   texts as paragraphs.
3. Web app: library, reader with tap-to-reveal, checkpoint, session summary, built-in flashcards.
4. Accounts and hosting; Anki and CSV export.
5. Paragraph selection by known-word share; modernised editions; familiar rewording.
6. Boekenwurm for Kobo: KOReader plugin with the same rules and word statistics.

## Open questions


- A licence for the code (and separately for any data the project publishes).

## Decided

- The page flips to English (the owner's account only, for now): a button between Previous and Next turns the page
  over to the paragraph in English and back, as often as she likes; nothing about the session changes, so no fout is
  used and no streak breaks, and the summary only says how many times she looked. English comes from Claude with her
  key (a batch of about 1,200 words from the page on, or the whole book at once, Sonnet 5.5 by default for accuracy:
  about $1 for a 60,000-word novel) or from a translation file matched to the book by its letters. A translation is
  checked before it is kept: one English paragraph per Dutch one, none missing, left in Dutch, or far shorter or
  longer. English stays on the device and is deleted with the book. Later, readers may bring their own English
  edition instead. 2026-12-13.

- Words in their sentence are back, for readers with Claude access (the owner's admin account and her own key, for
  now): every tapped word is explained in its sentence unless she turns it off, and Claude is the last place a word's
  meaning is looked for, or the first, if she chooses "Ask Claude before Google Translate" (it costs more on her key
  but keeps Google's 200 a day for when Claude can't answer). The rule is `apps/web/src/lib/lookuporder.ts`. Grading,
  Match my level and cover reading stay removed. Whether Claude features become a paid tier is open (costs below,
  "Claude as a paid tier"). 2026-11-27.

- Claude is used only to read page structure, on the owner's admin account with her own key: Google, Google with
  Claude for the paragraphs (Claude can't change a letter of Google's text), or Claude instead of Google, her choice.
  Removed for everyone: grading books on upload (the reader sets the level, with the word match as a hint), Match my
  level (rewriting paragraphs at the reader's level, already owner-only), words explained in their sentence (and
  Claude as the last place a tapped word's meaning is looked for), and reading the title, author and ISBN from a cover
  photo. Meanings Claude gave earlier stay with the reader; its cached replies are deleted from the device. 2026-11-27.

- A secret Mörk Borg game mode, the Hex-bound Collector (docs/HEXBOUND.md): the code `Mork Borg` opens it; each turn is
  a random unread page of more than 20 words from a book at least one level above the reader (same level from B2 up);
  fouten from 25%, 3 points less every turn, to a single fout; no XP and no change to the reader's place; death after
  a turn unlocks a hidden badge. The game stays on the device. 2026-11-21.

- Google page reading: a hard limit of 20 pages a day for the whole account, across all books (no per-book sections
  of 20, and no reading on the device past the limit); a soft limit of 200 pages in a calendar month, at which the
  owner gets one alert per reader per month by email (contact@emergencepathways.org, naming the reader's account
  email) and on her phone. 2026-11-20.

- Page photos are deleted once their page is read and checked (no different number, unsure words or other flag);
  photos still to check are kept for the review, and the next visit cleans up any left behind. Photographed books are
  in the data export as title, author, ISBN, level, pages read and progress, never their text (docs/PRIVACY.md).
  2026-11-20.

- Photographing books (and scanned PDFs) is for access-code holders only, read by Google Cloud Vision; on-device
  reading isn't good enough to release. Already photographed books stay readable for everyone. 2026-11-20.

- 20-page milestones: every 20 new pages read in a book earn 100 XP, in every kind of book (printed page numbers
  for photographed books and PDFs that have them; 250 words a page otherwise), in unlimited lookup mode too. Each
  milestone pays once per book; pages read before this existed, and leaps of more than 20 pages (Go to), move the
  count on without paying. It is not an achievement: it has its own unlock banner at the top of the screen and isn't
  listed with the badges. 2026-11-18.

- The fouten shown are free reveals: "3 fouten" lets the reader reveal 3 words and the 4th ends the run; at the
  streak floor of 1, one reveal per paragraph is always free and the 2nd ends it (`failWhen: "exceeds"`, now the
  default). Replaces "the last strike ends the run" (2026-11-06). 2026-11-18.

- Localization: one setting for the reader's language (English, Ukrainian, Arabic MSA), on the welcome screen and in
  Account → Settings → Localization. No translation budget: AI-drafted catalogs marked as drafts, native-speaker review
  invited (Weblate's free hosting for open source is the suggested way to collect it). Meanings stay English for now.
  2026-11-17.

- Diary: 20 Dutch prompts (gentle #13 and #15, Skip); the week's first entry 600 XP, further entries 30 XP each (any
  number a day, all counting towards the 20); all 20 a one-time 2,000 XP; then free writing on the same weekly rewards.
  A weekly Home card and an opt-in weekly notification until all 20 are written; Diary badge at 5/10/15/20. Entries
  stay on the reader's device; corrections by LanguageTool's free API from the reader's device, only with consent
  asked on the first visit. 2026-11-17.

- Text size next to the font under the page: Small, Medium (the original size, default) and Large. It scales the book
  text and the word cards; Me → Reading has the same choice. 2026-11-17.

- The reader shows only "x of y fouten" above the page: no pips, percentage, XP or rank while reading. Match my level
  is experimental and shown only to the owner's admin account (feature "admin", migration 0010). A Font button under
  the page picks one of three open-licence pairings (Literata + Atkinson Hyperlegible Next by default; Source Serif 4 +
  Source Sans 3; Newsreader + Lexend), bundled with the app so no font service sees readers' addresses. 2026-11-16.

- A tapped word's meaning opens just under the word, over the text below it (above the word when there's no room
  on screen), with an arrow to the word; × or Escape closes it, a tap elsewhere closes it, a tap on another word
  moves it. It never covers the buttons under the paragraph: the paragraph makes room. 2026-11-16.

- The day's reviews: at most 90 cards due a day, the rest wait in the pool; a set of 30 holds 5 new common words
  (15 a day at most), the reader's flagged list words up to 40% (80% when read and tapped in the last 2 days), and the
  pool fills the rest. Fixed by the owner, not reader settings. Reviewing all 90 earns double review XP (600, once a
  day). 2026-11-16.

- Word lists and the Words tab: the common 5,000 words in one tap (progress through 500, 1,000, 2,000 and 5,000,
  a badge tier for each learned in full) and lists the reader imports (paste, text, CSV, Excel, Anki), kept on the
  device. Learned = 10 paragraphs read without a tap (not in unlimited lookup mode) and, if ever tapped, Easy in
  review for 2 weeks. A list word's colour is the worse of its recent taps and its review rating; seen-but-never-tapped
  words look different, words not seen yet are faded. List words rated Hard or Medium lead every review. 2026-11-16.

- Unlimited lookup mode: unlocked by any badge at Bronze (a one-off counts), switched on and off in the reader
  ("Unlimited ∞"; the choice is remembered). No fouten: every paragraph passes and no streak builds, so there is no
  streak bonus and the run doesn't count towards the Streak badge. Paragraphs earn a quarter of the XP (× 1.5 above
  the reader's rank). "End and study these words" closes the session, and studying its words earns 80 XP instead of
  40. Rules: `LOOKUP_MODE_RULES` (checkpoint.ts), `lookupModeUnlocked` (achievements.ts). 2026-11-15.

- A strike is called a *fout* in the app ("Fouten" over the pips, "no fout"): "strike" is a baseball word that means
  nothing to Dutch speakers. The code and this document keep "strike" as the internal name. 2026-11-13.
- The streak token survives as an XP bonus: a run of 10 paragraphs or more in a session earns 200 XP, once per
  session, never in unlimited lookup mode. No prompt and no token count. The A0 title is *Nieuwkomer* until the reader
  unlocks another title. 2026-11-13.

- Levels and XP (testing; tuned before the iOS and Android launch). Every reader starts at rank A0 and rises by XP
  alone; ranks are a status, not a gate (the reading level for meanings and Match my level is chosen separately).
  A paragraph is 20 XP, 40 on a streak, 5 when it ends a run or in unlimited lookup mode; reading XP is × 1 to × 1.4
  by rank and × 1.5 in a book a level or more above the rank. A book is 1,000 XP (500 again); a flashcard session 40
  (10 cards or every card due, up to 3 a day; 80 after a lookup-mode session); a review set finished, once a day,
  300; each achievement tier 80. A0 → A1 is 600 XP, then level n costs 30,000 × n^2.2 rounded to 5,000. The
  level-up offer and streak tokens are retired. Rules and numbers: packages/engine/src/xp.ts, achievements.ts,
  play.ts; the plan with the reasoning is the owner's "levels, XP and achievements" document. 2026-11-13.

- Colour-coded text (Me → Reading, off by default): a word revealed before is coloured by its reveals in the last
  14 days, this session included: 1–3 green, 4–6 yellow (amber, for readability), 7 or more red; never revealed,
  and names, stay plain. Yellow is also underlined dashed and red solid, so colour isn't the only cue. The rule is
  `wordColor` in packages/engine/words.ts. 2026-11-13.

- Looking back never costs anything: "← Previous" at the end of every paragraph shows the paragraph before (and
  further back), and "Re-read the last paragraph" on the session summary shows the one just finished. Taps there show
  meanings only: no strike, nothing counted, the session waits. The strikes give way to a clear "No strikes here"
  banner. 2026-11-13.
- Google translations are shared by all readers: a word translated for one reader is served to the next without a
  Google call or a lookup. A reader can report a wrong one with the right meaning, which is theirs at once; three
  different readers hide it until the owner reviews it. 2026-11-13.

- Paragraphs of fewer than 7 words are read together with the next paragraph, for every book. 2026-11-12.
- Google page reading (Cloud Vision) is tested by the owner behind an access code before it becomes a paid feature:
  code holders get 20 pages a day, then the device reader, flagged; everyone else keeps the free device reader. Cloud
  Translation can't read photos, so Vision is the Google service for it. 2026-11-12.

- Google Translate is limited to 200 words per reader per day, counted in the account; every meaning found is saved
  per reader and checked before Google; past the limit the reader connects Claude, types the meaning, or waits.
  2026-11-11. The Google call moved into a Supabase Edge Function so the key stays server-side and the limit can't be
  skipped; lookups therefore need a signed-in reader (signed out, the reader is offered to sign in, connect Claude or
  type the meaning). 2026-11-11.
- A tap counts only when a meaning is found (dictionary, Google Translate, compound parts, or Claude); otherwise it is
  free. Google Cloud Translation runs on Boekenwurm's own key, held by the translate function and restricted to the
  Translation API and a daily quota inside the free tier; only the tapped word is sent. Readers can delete books from the ••• button on each
  cover. 2026-11-11.
- Photographed books: the reader sets the first page to read and the last page, and progress counts the pages
  between; photos come in sections of up to 20 per visit; a retake keeps the photo's place; reading is in order, with
  Go to page. 2026-11-11.
- Photographed pages are numbered by capture order from the first page, not by the number read from the photo
  (stylised page numbers were misread). The number read is shown next to each page's number; a difference is
  flagged and the reader can change the number, and the photos after it follow. 2026-11-11.
- A gap in the page numbers is asked about at the end of a section: a missed page is photographed and slots into
  place, or the page is marked as having no text (children's books: pictures, maps, pages left out on purpose),
  which counts it as read. 2026-11-11.
- Hosted on Cloudflare Pages with a generic address (`*.pages.dev`), deployed by GitHub Actions; nothing is preloaded
  in the app except the open dictionary. 2026-11-11.
- The app: a web app that installs to the home screen (no app stores), React + Vite, Supabase (EU) with email-link
  and Google sign-in; an open Wiktionary dictionary for everyone plus a private textbook import. See ARCHITECTURE.md.
  2026-11-09.
- AI never runs on Boekenwurm's budget: Claude features use the reader's own key. Without one, free mode reads page
  photos on the device and the reader sets book levels. 2026-11-09.

- ~~The last strike ends the run (3 strikes: the 3rd reveal fails).~~ 2026-11-06; replaced 2026-11-18 (above).
- During a streak the strike minimum drops on every paragraph, long or short. 2026-11-06.
- A 10-paragraph streak earns one token per session; three tokens from separate sessions offer the next level. 2026-11-06.
- Every level reached earns its badge and title, starting level included. 2026-11-06.
- Books above the reader's level are ranked on upload and, by choice, matched to the reader's level paragraph by
  paragraph, with the original one tap away. Words get an explanation in their sentence online. Readers bring their own
  Claude key. 2026-11-06.
