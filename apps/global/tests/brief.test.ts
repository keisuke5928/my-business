import { describe, expect, it } from "vitest";
import { cleanBrief, lateWarn, tasksForPlace, type Brief } from "../src/lib/brief";
import { itemNameOk, tasksWithItems } from "../src/lib/brief";
import cfg from "../config/brief.json";

const b: Brief = { task: "bath", place: "大浴場", time: "09:00", day: "2026-12-12" };

describe("今日の指示書：形と知らせ", () => {
  it("形がおかしい指示書は使わない", () => {
    expect(cleanBrief(b)).toEqual(b);
    expect(cleanBrief({ ...b, time: "9:00" })).toBeNull();
    expect(cleanBrief({ ...b, time: "24:00" })).toBeNull();
    expect(cleanBrief({ ...b, day: "12/12" })).toBeNull();
    expect(cleanBrief({ ...b, task: "" })).toBeNull();
    expect(cleanBrief(null)).toBeNull();
  });
  it("30分前から時刻までに了解がない人がいれば知らせる", () => {
    const t = new Date(2026, 11, 12, 9, 0).getTime();
    expect(lateWarn(b, t - 31 * 60000, 1)).toBe(false);
    expect(lateWarn(b, t - 30 * 60000, 1)).toBe(true);
    expect(lateWarn(b, t - 1, 1)).toBe(true);
    expect(lateWarn(b, t, 1)).toBe(false);
    expect(lateWarn(b, t - 10 * 60000, 0)).toBe(false);
  });
  it("ひな形の仕事は、どれも en と my の訳がある（AIの訳、未確認）", () => {
    expect(cfg.checked).toBe(false);
    for (const x of [...cfg.tasks, ...cfg.places]) { expect(x.tr.en).toBeTruthy(); expect(x.tr.my).toBeTruthy(); }
    expect(new Set(cfg.tasks.map((x) => x.id)).size).toBe(cfg.tasks.length);
  });
});

describe("今日の指示書：ひな形の訳", () => {
  const all = [...cfg.tasks, ...cfg.places] as { ja: string; tr: Record<string, string> }[];
  it("どの仕事と場所にも、5つの言葉の訳がある", () => { for (const x of all) for (const l of ["en", "my", "vi", "id", "ne"]) expect(x.tr[l], `${x.ja} ${l}`).toBeTruthy(); });
  it("ミャンマー語はミャンマー文字、ネパール語はデーバナーガリー文字", () => { for (const x of all) { expect(x.tr.my).toMatch(/[က-႟]/); expect(x.tr.ne).toMatch(/[ऀ-ॿ]/); } });
});

describe("場所に合う仕事だけ出す（23章1の7の16）", () => {
  const ids = cfg.tasks.map((x) => x.id);
  it("リネン室はリネンとタオルだけ", () => { expect(tasksForPlace("リネン室{しつ}", cfg.places, ids).sort()).toEqual(["linen", "towel"]); });
  it("チームで足した場所は全部の仕事", () => { expect(tasksForPlace("別館", cfg.places, ids)).toEqual(ids); });
  it("どの場所にも1つ以上の仕事があり、どの仕事もどこかの場所で選べる", () => {
    for (const p of cfg.places) expect(tasksForPlace(p.ja, cfg.places, ids).length).toBeGreaterThan(0);
    for (const id of ids) expect(cfg.places.some((p) => tasksForPlace(p.ja, cfg.places, ids).includes(id))).toBe(true);
  });
});

describe("宿が足した仕事（23章1の7の21）", () => {
  const it0 = (id: string, places: string[], off = false) => ({ id, kind: "task" as const, ja: id, places, tr: {}, checked: {}, off, by: "x", at: 1 });
  it("その場所に出す仕事と、全部の場所の仕事が先に出る。消したものは出ない", () => {
    const items = [it0("a", ["リネン室"]), it0("b", []), it0("c", ["客室"]), it0("d", [], true), { ...it0("p", []), kind: "place" as const }];
    expect(tasksWithItems("リネン室", ["linen", "towel"], items)).toEqual(["a", "b", "linen", "towel"]);
    expect(tasksWithItems("客室", ["room"], items)).toEqual(["b", "c", "room"]);
  });
  it("名前は1〜30文字", () => { expect(itemNameOk("")).toBe(false); expect(itemNameOk("あ".repeat(31))).toBe(false); expect(itemNameOk("浴衣を たたむ")).toBe(true); });
});

import { isOk, isUnsure, nextSlot, placeAndTask } from "../src/lib/brief";
describe("分からない・了解・時間の初期値・場所の重なり", () => {
  it("了解のあとに押した「分からない」は、片づいていない", () => {
    expect(isUnsure({ unsureAt: 5 })).toBe(true);
    expect(isUnsure({ okAt: 10, unsureAt: 5 })).toBe(false);
    expect(isUnsure({ okAt: 10, unsureAt: 20 })).toBe(true);
    expect(isOk({ okAt: 10, unsureAt: 20 })).toBe(false);
    expect(isOk({ okAt: 30, unsureAt: 20 })).toBe(true);
    expect(isUnsure(undefined)).toBe(false);
  });
  it("時間は次の30分の区切り", () => {
    expect(nextSlot(new Date(2026, 0, 1, 9, 0))).toBe("09:00");
    expect(nextSlot(new Date(2026, 0, 1, 9, 1))).toBe("09:30");
    expect(nextSlot(new Date(2026, 0, 1, 14, 40))).toBe("15:00");
    expect(nextSlot(new Date(2026, 0, 1, 2, 0))).toBe("05:00");
    expect(nextSlot(new Date(2026, 0, 1, 23, 50))).toBe("23:30");
  });
  it("仕事に場所の名前が入っていれば、場所を出さない", () => {
    expect(placeAndTask("客室{きゃくしつ}", "客室{きゃくしつ}の 掃除{そうじ}")).toBe("客室{きゃくしつ}の 掃除{そうじ}");
    expect(placeAndTask("フロント", "お客様{きゃくさま}の お迎{むか}え")).toBe("フロント　お客様{きゃくさま}の お迎{むか}え");
  });
});
