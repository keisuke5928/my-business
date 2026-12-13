import { describe, expect, it } from "vitest";
import { toFields, toggleAll, toggleOne } from "../src/lib/to";

const ms = ["a", "b", "c"];
describe("指示のあて先", () => {
  it("全員", () => expect(toFields({ all: true, ids: [] }, ms)).toEqual({ to: "all" }));
  it("1人だけなら、今までと同じ形（to に uid）", () => expect(toFields({ all: false, ids: ["b"] }, ms)).toEqual({ to: "b" }));
  it("何人か選ぶと list と toList", () => expect(toFields({ all: false, ids: ["a", "c"] }, ms)).toEqual({ to: "list", toList: ["a", "c"] }));
  it("だれも選んでいないと送れない", () => expect(toFields({ all: false, ids: [] }, ms)).toBeNull());
  it("チームにいない人と重なりは外す", () => expect(toFields({ all: false, ids: ["a", "x", "a"] }, ms)).toEqual({ to: "a" }));
  it("1人を押すと、全員の印は外れる", () => expect(toggleOne({ all: true, ids: [] }, "b")).toEqual({ all: false, ids: ["b"] }));
  it("もう一度押すと外れる", () => expect(toggleOne({ all: false, ids: ["a", "b"] }, "a")).toEqual({ all: false, ids: ["b"] }));
  it("全員を押すと、1人ずつの印は外れる", () => expect(toggleAll({ all: false, ids: ["a"] })).toEqual({ all: true, ids: [] }));
});
