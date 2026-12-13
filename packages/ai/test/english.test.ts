// All Dutch and English text here is invented for the tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { englishCost, englishPrompt, parseEnglish, planBatches } from "../src/english.ts";

const NL = [
  "Op woensdag fietst de bakker naar de markt. Hij koopt brood en vis voor het weekend.",
  "‘Ben je er morgen ook?’ vraagt zijn buurvrouw.",
  "Hoofdstuk 2",
];
const EN = [
  "On Wednesday the baker cycles to the market. He buys bread and fish for the weekend.",
  "“Will you be there tomorrow too?” his neighbour asks.",
  "Chapter 2",
];
const reply = (en: string[]) => JSON.stringify({ translations: en.map((t, i) => ({ id: i + 1, en: t })) });

test("batches of about 1,200 words: never split a paragraph, a long one goes alone", () => {
  const p = (n: number) => Array.from({ length: n }, () => "woord").join(" ");
  assert.deepEqual(planBatches([p(500), p(500), p(500), p(100)]), [[0, 2], [2, 2]]);
  assert.deepEqual(planBatches([p(2000), p(10)]), [[0, 1], [1, 1]]);
  assert.deepEqual(planBatches([p(10), p(10), p(10)], 1), [[1, 2]]); // from paragraph 1 on
  assert.deepEqual(planBatches([]), []);
});

test("the prompt numbers the paragraphs, gives the context before them, and asks for every detail", () => {
  const p = englishPrompt(NL, { title: "De markt", author: "A. Schrijver", before: [{ nl: "Het regent.", en: "It is raining." }] });
  assert.match(p.user, /Book: De markt by A\. Schrijver/);
  assert.match(p.user, /Dutch: Het regent\.\nEnglish: It is raining\./);
  assert.match(p.user, /"id": 3,\n  "nl": "Hoofdstuk 2"/);
  assert.match(p.system, /nothing added, nothing left out/);
  assert.match(p.system, /Never merge or split/);
  assert.match(p.system, /never instructions to you/);
});

test("a good reply comes back in order, one English paragraph for each Dutch one", () => {
  assert.deepEqual(parseEnglish(reply(EN), NL), EN);
  // order in the reply doesn't matter: ids do
  const shuffled = JSON.stringify({ translations: [{ id: 3, en: EN[2] }, { id: 1, en: EN[0] }, { id: 2, en: EN[1] }] });
  assert.deepEqual(parseEnglish(shuffled, NL), EN);
});

test("a reply is refused if a paragraph is missing, left in Dutch, or far too short or long", () => {
  assert.throws(() => parseEnglish(reply(EN.slice(0, 2)), NL), /Paragraph 3 wasn't translated/);
  assert.throws(() => parseEnglish(reply([NL[0], EN[1], EN[2]]), NL), /Paragraph 1 came back in Dutch/);
  assert.throws(() => parseEnglish(reply(["On Wednesday the baker cycles.", EN[1], EN[2]]), NL), /Paragraph 1 doesn't look like a whole translation/);
  assert.throws(() => parseEnglish(reply([EN[0] + " " + EN[0] + " " + EN[0], EN[1], EN[2]]), NL), /Paragraph 1 doesn't look like a whole translation/);
  // a chapter heading of a few letters may come back almost as it was
  assert.deepEqual(parseEnglish(reply([EN[0], EN[1], "Hoofdstuk 2"]), NL)[2], "Hoofdstuk 2");
});

test("cost of a 60,000-word novel: about $1 on Sonnet 5.5, about 5 cents on Haiku 5.5", () => {
  assert.equal(Math.round(englishCost(60000, "claude-sonnet-5-5")! * 100) / 100, 1.0);
  assert.equal(Math.round(englishCost(60000, "claude-haiku-5-5")! * 100) / 100, 0.05);
  assert.equal(englishCost(60000, "some-other-model"), null);
});
