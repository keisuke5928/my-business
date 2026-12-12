// テスト用チームで、1つの端末から役割を切り替えて画面を確かめる（2026年12月12日、仕様23章1の7の23）。
// 役割ごとに、別の名前のないログインを端末に覚えておく（Firebase のアプリの名前を役割ごとに分ける）。決まり（firestore.rules）は変えない。
// ここは画面に関係しない計算だけ（テストしやすくするため）。
import { ROLES } from "./team";
import type { Role } from "../state";

export interface TestSaved { team: string; home: Role; codes: Record<Role, string> }
const isRole = (r: unknown): r is Role => typeof r === "string" && (ROLES as readonly string[]).includes(r);
const CODE = /^[A-Z0-9]{4}-?[A-Z0-9]{4}$/;

// 端末に覚えた中身を読む。形がちがえば使わない
export function parseSaved(raw: string | null): TestSaved | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<TestSaved>;
    if (typeof v.team !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(v.team) || !isRole(v.home) || !v.codes) return null;
    for (const r of ROLES) if (typeof v.codes[r] !== "string" || !CODE.test(v.codes[r])) return null;
    return { team: v.team, home: v.home, codes: Object.fromEntries(ROLES.map((r) => [r, v.codes![r]])) as Record<Role, string> };
  } catch (e) { return null; }
}

// アドレスの ?as=役割。テスト用の中身を覚えている端末で、最初に入った役割とちがうときだけ使う
export function parseAs(search: string, saved: TestSaved | null): Role | "" {
  if (!saved) return "";
  const r = new URLSearchParams(search).get("as");
  return isRole(r) && r !== saved.home ? r : "";
}

// 役割を切り替えるときのアドレス。最初に入った役割に戻るときは ?as を外す
export function switchHref(href: string, to: Role, saved: TestSaved): string {
  const u = new URL(href);
  if (to === saved.home) u.searchParams.delete("as"); else u.searchParams.set("as", to);
  return u.toString();
}

// この端末とアドレスから、いまの役割（?as）を読む。fb.ts がアプリを作る前に使うので、Firebase には触らない
export const TEST_KEY = "glb-test";
export function savedHere(): TestSaved | null {
  try { return parseSaved(localStorage.getItem(TEST_KEY)); } catch (e) { return null; }
}
export function asHere(): Role | "" {
  if (typeof location === "undefined") return "";
  return parseAs(location.search, savedHere());
}
