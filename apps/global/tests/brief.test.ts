import { describe, expect, it } from "vitest";
import { buildChecks, cleanBrief, lateWarn, otherTimes, outcomeOf, tasksForPlace, whatToAsk, wrongOf, type Brief, type BriefRead } from "../src/lib/brief";
import cfg from "../config/brief.json";

const b: Brief = { task: "bath", place: "大浴場", time: "09:00", day: "2026-12-12" };
const full = (i: number, ok = true, x: Partial<BriefRead> = {}): BriefRead => ({ instr: `i${i}`, task: "bath", place: "大浴場", time: "09:00", okAt: i, asked: ["time", "place", "task"], firstOk: ok, ...x });

describe("今日の指示書：確かめ問題をいつ出すか", () => {
  it("はじめは全部出す", () => expect(whatToAsk([], b, "new", false, false)).toEqual(["time", "place", "task"]));
  it("2回続けて正しいだけでは、まだ全部出す", () => expect(whatToAsk([full(1), full(2)], b, "new", false, false)).toHaveLength(3));
  it("3回続けて1回目で全部正しければ、省く", () => expect(whatToAsk([full(1), full(2), full(3)], b, "new", false, false)).toEqual([]));
  it("いちばん新しいのでまちがえたら、また全部出す", () => expect(whatToAsk([full(1), full(2), full(3), full(4, false)], b, "new", false, false)).toHaveLength(3));
  it("まちがえたあとに3回続けて正しければ、また省ける", () => expect(whatToAsk([full(1, false), full(2), full(3), full(4)], b, "new", false, false)).toEqual([]));
  it("省いた回と、変わった問いだけの正解は、続きを切らない", () => {
    const rs = [full(1), full(2), full(3), full(4, true, { asked: [] }), full(5, true, { asked: ["time"], time: "10:00" })];
    expect(whatToAsk(rs, { ...b, time: "10:00" }, "new", false, false)).toEqual([]);
  });
  it("時間か場所が前とちがうときは、その問いだけ", () => {
    const rs = [full(1), full(2), full(3)];
    expect(whatToAsk(rs, { ...b, time: "15:00" }, "new", false, false)).toEqual(["time"]);
    expect(whatToAsk(rs, { ...b, place: "客室" }, "new", false, false)).toEqual(["place"]);
  });
  it("自由文があるとき、「いつも出す」の人には、全部出す", () => {
    const rs = [full(1), full(2), full(3)];
    expect(whatToAsk(rs, b, "new", true, false)).toHaveLength(3);
    expect(whatToAsk(rs, b, "new", false, true)).toHaveLength(3);
  });
  it("ほかの仕事の記録は数えない", () => expect(whatToAsk([full(1, true, { task: "room" }), full(2, true, { task: "room" }), full(3, true, { task: "room" })], b, "new", false, false)).toHaveLength(3));
  it("今の指示そのものの記録は数えない", () => expect(whatToAsk([full(1), full(2), full(3, true, { instr: "new" })], b, "new", false, false)).toHaveLength(3));
});

describe("今日の指示書：問いの作り方", () => {
  const places = cfg.places.map((p) => p.ja), tasks = cfg.tasks.map((t) => t.id);
  it("3択で、正しい答えが1つだけ入る", () => {
    const cs = buildChecks({ ...b, place: places[3] }, ["time", "place", "task"], places, tasks, "x1");
    expect(cs).toHaveLength(3);
    for (const c of cs) { expect(c.choices).toHaveLength(3); expect(new Set(c.choices).size).toBe(3); }
    expect(cs[0].choices[cs[0].answer]).toBe("09:00");
    expect(cs[1].choices[cs[1].answer]).toBe(places[3]);
    expect(cs[2].choices[cs[2].answer]).toBe("bath");
  });
  it("同じ指示なら、何度作っても同じ並び", () => expect(buildChecks(b, ["place", "task"], places, tasks, "x2")).toEqual(buildChecks(b, ["place", "task"], places, tasks, "x2")));
  it("場所の選択肢が足りない問いは作らない", () => expect(buildChecks(b, ["place"], ["大浴場", "客室"], tasks, "x3")).toEqual([]));
  it("まちがいの時間は1日の中で選ぶ", () => { expect(otherTimes("00:30")).toEqual(["01:30", "02:30"]); expect(otherTimes("23:30")).toEqual(["22:30", "21:30"]); });
  it("まちがえた問いの番号を返す", () => { const cs = buildChecks(b, ["time", "task"], places, tasks, "x4"); expect(wrongOf(cs, [cs[0].answer, (cs[1].answer + 1) % 3])).toEqual([1]); expect(wrongOf(cs, [undefined, cs[1].answer])).toEqual([0]); });
});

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

describe("今日の指示書：送った人に見せる結果", () => {
  it("まだ", () => expect(outcomeOf(null).kind).toBe("none"));
  it("「分からない」だけ", () => expect(outcomeOf({ instr: "i", unsureAt: 1 }).kind).toBe("unsure"));
  it("1回目で全部正しい", () => expect(outcomeOf(full(1))).toEqual({ kind: "first", missed: [] }));
  it("迷った所を出す（知らない名前は出さない）", () => expect(outcomeOf(full(1, false, { missed: ["place", "x"] }))).toEqual({ kind: "retry", missed: ["place"] }));
  it("前の形（missed がない）でまちがえた記録も「選び直した」になる", () => expect(outcomeOf(full(1, false))).toEqual({ kind: "retry", missed: [] }));
  it("問いを省いた了解", () => expect(outcomeOf(full(1, true, { asked: [] })).kind).toBe("skip"));
  it("了解のあとは「分からない」より了解を出す", () => expect(outcomeOf(full(1, true, { unsureAt: 1 })).kind).toBe("first"));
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
