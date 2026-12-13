import { describe, expect, it } from "vitest";
import { parseAs, parseSaved, switchHref } from "../src/lib/testRole";

const ok = { team: "4d59ea5863684d2f", home: "admin", codes: { mm: "ABCD-2345", ja: "EFGH-2345", leader: "JKMN-2345", admin: "PQRS-2345" } };
describe("テスト用チームの役割の切り替え", () => {
  it("覚えた中身は形が合うときだけ使う", () => {
    expect(parseSaved(JSON.stringify(ok))?.home).toBe("admin");
    expect(parseSaved(null)).toBeNull();
    expect(parseSaved("{")).toBeNull();
    expect(parseSaved(JSON.stringify({ ...ok, home: "boss" }))).toBeNull();
    expect(parseSaved(JSON.stringify({ ...ok, codes: { ...ok.codes, mm: "<x>" } }))).toBeNull();
    expect(parseSaved(JSON.stringify({ ...ok, team: "a/b" }))).toBeNull();
  });
  it("?as は覚えた中身があって、最初の役割とちがうときだけ", () => {
    const s = parseSaved(JSON.stringify(ok));
    expect(parseAs("?as=leader", s)).toBe("leader");
    expect(parseAs("?as=admin", s)).toBe("");
    expect(parseAs("?as=boss", s)).toBe("");
    expect(parseAs("?as=mm", null)).toBe("");
  });
  it("切り替えのアドレス", () => {
    const s = parseSaved(JSON.stringify(ok))!;
    expect(switchHref("https://x.web.app/global/", "mm", s)).toBe("https://x.web.app/global/?as=mm");
    expect(switchHref("https://x.web.app/global/?as=mm#a", "admin", s)).toBe("https://x.web.app/global/#a");
  });
});
