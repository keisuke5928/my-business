import { describe, expect, it } from "vitest";
import { clean, hasMyanmar, parseJsonText, prompt } from "../src/lib/ai";
import { dangerKind } from "../src/lib/danger";
import text from "../config/text.json";
import examples from "../config/examples.json";

describe("AIの答えを整える", () => {
  it("決まりの外の risk は空にする", () => { expect(clean("my2ja", { ja: "けがをしました", risk: "xxx" })).toEqual({ ja: "けがをしました", risk: "" }); });
  it("コードの囲みがあっても読める", () => { expect(parseJsonText('```json\n{"my":"က","back":"か"}\n```')).toEqual({ my: "က", back: "か" }); });
  it("指示に元の文が入る", () => { expect(prompt("ja2my", "危ないです")).toContain("危ないです"); });
});
describe("ミャンマー語の文言と例", () => {
  const all: string[] = [];
  const walk = (o: unknown) => { if (o && typeof o === "object") { if ("my" in (o as object) && typeof (o as { my: unknown }).my === "string" && (o as { my: string }).my) all.push((o as { my: string }).my); Object.values(o as object).forEach(walk); } };
  walk(text.mm); walk(examples);
  it("すべてミャンマー文字で書かれている（Unicode）", () => { expect(all.length).toBeGreaterThan(30); expect(all.every(hasMyanmar)).toBe(true); });
  it("Zawgyi だけで使う字の並び（ေ が子音の前）がない", () => { expect(all.filter((t) => /(^|\s)ေ/.test(t))).toEqual([]); });
  it("例の言い方は、日本語とミャンマー語がそろっている", () => { expect(examples.phrases.every((p) => p.ja && p.my && (p.from === "ja" || p.from === "mm"))).toBe(true); });
});
describe("急ぐ内容の見分け（日本語に訳したあと）", () => {
  it("けが、辞めたい", () => { expect(dangerKind("手をけがしました")).toBe("body"); });
});
