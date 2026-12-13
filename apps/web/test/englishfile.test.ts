// All Dutch and English text here is invented for the tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { matchEnglish, readEnglishFile, type EnglishFile } from "../src/lib/englishfile.ts";

const file: EnglishFile = {
  format: "boekenwurm-english", version: 1,
  paragraphs: [
    { nl: "Het regent al de hele dag in Den Haag.", en: "It has been raining all day in The Hague." },
    { nl: "‘Kom je?’", en: "“Are you coming?”" },
    { nl: "‘Ja, ik kom eraan,’ zegt Sem.", en: "“Yes, I'm on my way,” says Sem." },
    { nl: "Daarna fietsen ze samen naar het strand.", en: "Then they cycle to the beach together." },
  ],
};

test("each of the book's paragraphs gets its English, matched by letters (spacing, quotes and case don't matter)", () => {
  const book = ["Het regent al de hele  dag in Den Haag.", "'Kom je?'", "'Ja, ik kom eraan,' zegt Sem.", "daarna fietsen ze samen naar het strand"];
  assert.deepEqual([...matchEnglish(book, file)], [
    [0, "It has been raining all day in The Hague."], [1, "“Are you coming?”"], [2, "“Yes, I'm on my way,” says Sem."], [3, "Then they cycle to the beach together."],
  ]);
});

test("a short paragraph the import joined to the next gets both English paragraphs, joined", () => {
  const book = ["Het regent al de hele dag in Den Haag.", "‘Kom je?’ ‘Ja, ik kom eraan,’ zegt Sem.", "Daarna fietsen ze samen naar het strand."];
  assert.deepEqual(matchEnglish(book, file).get(1), "“Are you coming?” “Yes, I'm on my way,” says Sem.");
  assert.equal(matchEnglish(book, file).size, 3);
});

test("paragraphs the file doesn't have are left without English; the rest still match", () => {
  const book = ["Een alinea die niet in het bestand staat.", "Daarna fietsen ze samen naar het strand.", "Het regent al de hele dag in Den Haag."];
  assert.deepEqual([...matchEnglish(book, file).keys()], [1, 2]);
});

test("only Boekenwurm English files are read", () => {
  assert.throws(() => readEnglishFile("not json"), /isn't JSON/);
  assert.throws(() => readEnglishFile('{"paragraphs":[]}'), /isn't a Boekenwurm English translation file/);
  assert.throws(() => readEnglishFile('{"format":"boekenwurm-english","version":1,"paragraphs":[{"nl":"x","en":" "}]}'), /no translated paragraphs/);
  assert.equal(readEnglishFile(JSON.stringify(file)).paragraphs.length, 4);
});
