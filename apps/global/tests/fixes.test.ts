// みんなで育てるマニュアル（23章2）の決まりごと
import { describe, expect, it } from "vitest";
import { canApply, cleanFix, openFixes, ruleChanged, targetOf, unseenWays, wayKey, waysOf, type Fix, type Way } from "../src/lib/fixes";

const way = (id: string, o: Partial<Way> = {}): Way => ({ id, lesson: "l07", step: 0, text: "x", by: "ld", at: 1, ...o });
const fix = (id: string, o: Partial<Fix> = {}): Fix => ({ id, target: "lesson:l07", step: 0, kind: "unclear", text: "x", by: "mm", at: 1, status: "new", ...o });

describe("直しを出す", () => {
  it("形をととのえる。空や知らない種類は出さない", () => {
    expect(cleanFix("lesson:l07", 2, "wrong", "  向きがちがう ")).toEqual({ target: "lesson:l07", step: 2, kind: "wrong", text: "向きがちがう" });
    expect(cleanFix("lesson:l07", 2, "wrong", "   ")).toBeNull();
    expect(cleanFix("lesson:l07", 2, "bad", "x")).toBeNull();
    expect(cleanFix("room:101", 2, "wrong", "x")).toBeNull();
    expect(cleanFix("rule:abc", 99, "missing", "x")?.step).toBe(-1);
    expect(cleanFix("rule:abc", -1, "missing", "あ".repeat(500))?.text.length).toBe(400);
  });
  it("先を読み分ける", () => {
    expect(targetOf("rule:abc")).toEqual({ kind: "rule", id: "abc" });
    expect(targetOf("lesson:l07")).toEqual({ kind: "lesson", id: "l07" });
  });
  it("まだ見ていない直しだけ、古い順", () => {
    expect(openFixes([fix("b", { at: 2 }), fix("a", { at: 1 }), fix("c", { status: "in" })]).map((f) => f.id)).toEqual(["a", "b"]);
  });
});

describe("だれが入れられるか", () => {
  it("担当者はいつも。リーダーはアレルギーと配膳のほか。スタッフは入れられない", () => {
    expect(canApply("admin", "lesson:l05", ["卵の印"])).toBe(true);
    expect(canApply("leader", "lesson:l07", ["枕は窓のほう"])).toBe(true);
    expect(canApply("leader", "lesson:l05", ["お膳の向き"])).toBe(false);
    expect(canApply("leader", "rule:r1", ["えびの印を見る"])).toBe(false);
    expect(canApply("ja", "lesson:l07", ["x"])).toBe(false);
    expect(canApply("mm", "lesson:l07", ["x"])).toBe(false);
  });
});

describe("この宿のやり方", () => {
  it("戻したものは出さない。手順の順、全体は最後", () => {
    const ws = [way("a", { step: -1 }), way("b", { step: 2 }), way("c", { step: 0 }), way("d", { off: true }), way("e", { lesson: "l01" })];
    expect(waysOf(ws, "l07").map((w) => w.id)).toEqual(["c", "b", "a"]);
  });
  it("「わかった」を押していないものだけ「変わりました」", () => {
    const ws = [way("a"), way("b")];
    expect(unseenWays(ws, "l07", { [wayKey("a")]: 5 }).map((w) => w.id)).toEqual(["b"]);
    expect(unseenWays(ws, "l07", undefined).length).toBe(2);
  });
  it("決まりが「わかった」のあとに直されたら、もう一度", () => {
    expect(ruleChanged(10, 5)).toBe(true);
    expect(ruleChanged(10, 20)).toBe(false);
    expect(ruleChanged(undefined, 5)).toBe(false);
    expect(ruleChanged(10, undefined)).toBe(false);
  });
});
