// 宿ごとの差（INN_PACK）。渡さなければ空で汎用版のまま、形の合わないところは捨てる
import { describe, expect, it } from "vitest";
import { ALL_LESSONS, PACK, normPack } from "../src/innPack";
import base from "../config/lessons.json";

const lesson = (id: string) => ({ id, ver: 1, icon: "🏨", title: "て", goal: "て", steps: ["a"], ok: ["a"], ng: ["a"], why: "て", phrase: "て", quiz: [{ q: "q", choices: ["a", "b"], answer: 1 }] });

describe("宿ごとの差", () => {
  it("試験では渡していないので空。教材は汎用の10本だけ", () => {
    expect(PACK.inn).toBe("");
    expect(ALL_LESSONS.map((l) => l.id)).toEqual(base.lessons.map((l) => l.id));
  });
  it("inn- で始まる正しい形の教材だけ残す", () => {
    const p = normPack({ inn: "見本の宿", lessons: [lesson("inn-a"), lesson("l01"), { ...lesson("inn-b"), quiz: [{ q: "q", choices: ["a"], answer: 3 }] }] });
    expect(p.inn).toBe("見本の宿");
    expect(p.lessons.map((l) => l.id)).toEqual(["inn-a"]);
    expect(p.checked).toBe(false);
  });
  it("書きたすことは汎用の教材の id のときだけ。訳は版が合うものだけ使う", () => {
    const p = normPack({ inn: "x", lessons: [lesson("inn-a")], adds: { l07: "この宿では", zz: "x" }, addsTr: { en: { l07: "here", zz: "x" } },
      tr: { en: { "inn-a": { ver: 1, title: "t" }, "inn-z": { ver: 1 } } } });
    expect(p.adds).toEqual({ l07: "この宿では" });
    expect(p.addsTr.en).toEqual({ l07: "here" });
    expect(Object.keys(p.tr.en)).toEqual(["inn-a"]);
  });
  it("中身がなければ空", () => {
    expect(normPack(null).lessons).toEqual([]);
    expect(normPack("x").adds).toEqual({});
  });
});

describe("チームの宿パック（teams/<チーム>/settings/pack）", () => {
  it("読んだら宿の教材が先に並び、null で作ったときの形（ここでは空）に戻る", async () => {
    const m = await import("../src/innPack");
    expect(m.setTeamPack({ inn: "見本の宿", lessons: [lesson("inn-a")], adds: { l07: "この宿では" } })).toBe(true);
    expect(m.PACK.inn).toBe("見本の宿");
    expect(m.ALL_LESSONS.map((l) => l.id)).toEqual(["inn-a", ...base.lessons.map((l) => l.id)]);
    expect(m.isInnLesson("inn-a")).toBe(true);
    expect(m.innAdd("l07")).toBe("この宿では");
    expect(m.setTeamPack({ inn: "見本の宿", lessons: [lesson("inn-a")], adds: { l07: "この宿では" } })).toBe(false);
    expect(m.setTeamPack(null)).toBe(true);
    expect(m.PACK.inn).toBe("");
    expect(m.ALL_LESSONS.map((l) => l.id)).toEqual(base.lessons.map((l) => l.id));
    expect(m.isInnLesson("inn-a")).toBe(false);
  });
  it("宿名か教材がないものは使わない", async () => {
    const m = await import("../src/innPack");
    m.setTeamPack({ inn: "", lessons: [lesson("inn-a")] });
    expect(m.ALL_LESSONS.map((l) => l.id)).toEqual(base.lessons.map((l) => l.id));
    m.setTeamPack({ inn: "x", lessons: [] });
    expect(m.PACK.inn).toBe("");
    m.setTeamPack(null);
  });
});
