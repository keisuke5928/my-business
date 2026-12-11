// みんなで育てるマニュアル（23章2）の決まりごと。画面から切りはなして、テストできるようにしている。
// だれでも「ちがう／足りない／わかりにくい」と直しを出せる。リーダーか担当者が「入れる」と、
// 教材なら「この宿のやり方」として教材の下に出て、決まりなら決まりの文が変わる。
// アレルギーの話題と、配膳（l05）は、担当者だけが入れられる（5章4）。
import { dangerKind } from "./danger";

export const FIX_KINDS = ["wrong", "missing", "unclear"] as const;
export type FixKind = (typeof FIX_KINDS)[number];
export const FIX_JA: Record<FixKind, string> = { wrong: "ちがう", missing: "足りない", unclear: "わかりにくい" };
export const FIX_MAX = 400;
// 担当者だけが入れられる教材（アレルギーにつながる配膳）
export const ADMIN_ONLY_LESSONS = ["l05"];

// target は「lesson:l07」か「rule:<決まりのid>」。step は手順の番号（0から）。-1 は全体
export interface Fix { id: string; target: string; step: number; kind: FixKind; text: string; by: string; at: number; status: "new" | "in" | "no"; doneBy?: string; doneAt?: number; }
// 教材の下に出る「この宿のやり方」。off は「元に戻す」で消したもの（記録は残す）
export interface Way { id: string; lesson: string; step: number; text: string; by: string; at: number; fix?: string; from?: string; off?: boolean; offBy?: string; offAt?: number; }
// 決まりを直す前の形（前の形に戻せるように）
export interface RuleHist { id: string; rule: string; ja: string; why: string; by: string; at: number; }

export const isAllergy = (text: string): boolean => dangerKind(text || "") === "allergy";
export const targetOf = (target: string): { kind: "lesson" | "rule"; id: string } => {
  const i = target.indexOf(":");
  return { kind: target.slice(0, i) === "rule" ? "rule" : "lesson", id: target.slice(i + 1) };
};

// だれが入れられるか。担当者はいつも。リーダーは、アレルギーの話題と担当者だけの教材のほかは入れられる
export function canApply(role: string | null, target: string, texts: string[]): boolean {
  if (role === "admin") return true;
  if (role !== "leader") return false;
  const t = targetOf(target);
  if (t.kind === "lesson" && ADMIN_ONLY_LESSONS.includes(t.id)) return false;
  return !texts.some(isAllergy);
}

// 書いた直しをととのえる。空なら null
export function cleanFix(target: string, step: number, kind: string, text: string): Pick<Fix, "target" | "step" | "kind" | "text"> | null {
  const tx = (text || "").trim().slice(0, FIX_MAX);
  if (!tx || !/^(lesson|rule):[A-Za-z0-9_-]{1,40}$/.test(target)) return null;
  if (!(FIX_KINDS as readonly string[]).includes(kind)) return null;
  return { target, step: Number.isInteger(step) && step >= -1 && step < 30 ? step : -1, kind: kind as FixKind, text: tx };
}

export const openFixes = (fixes: Fix[]): Fix[] => fixes.filter((f) => f.status === "new").sort((a, b) => a.at - b.at);
// 教材に出ている「この宿のやり方」（戻したものは出さない）。手順の順、そのあと古い順
export const waysOf = (ways: Way[], lesson: string): Way[] =>
  ways.filter((w) => w.lesson === lesson && !w.off).sort((a, b) => (a.step < 0 ? 99 : a.step) - (b.step < 0 ? 99 : b.step) || a.at - b.at);
// 本人がまだ「わかった」を押していない、この宿のやり方。understood の鍵は「w_<id>」
export const wayKey = (id: string): string => `w_${id}`;
export const unseenWays = (ways: Way[], lesson: string, seen: Record<string, number> | undefined): Way[] =>
  waysOf(ways, lesson).filter((w) => !seen?.[wayKey(w.id)]);
// 決まりが「わかった」のあとに直されたか（chAt は直した時刻）
export const ruleChanged = (chAt: number | undefined, seenAt: number | undefined): boolean => !!chAt && !!seenAt && seenAt < chAt;
