// 退職者（CLAUDE.md 外国人スタッフ版の9）。名前を外して残す。サーバー側でも同じものを使う（sync.mjs が写す）。
//   ずっと残す（名前なし）：入社何か月目に何があったか（相談の種類、コンディション、教材、面談の記録）、退職の時期と理由の種類
//   退職のときに消す：在留期限、本人ひとりの答えと名前のつながり、目的ごとの同意
export const REASONS = ["end", "home", "fit", "people", "health", "move", "other"] as const;
export type Reason = (typeof REASONS)[number];
export const REASON_JA: Record<Reason, string> = { end: "契約・期間が終わった", home: "国に帰った", fit: "仕事が合わなかった", people: "職場の人間関係", health: "体調・家族の事情", move: "別の職場に移った", other: "そのほか・分からない" };
export const cleanReason = (v: unknown): Reason | "" => ((REASONS as readonly string[]).includes(String(v)) ? (v as Reason) : "");

const isYmd = (s: unknown): s is string => typeof s === "string" && /^20\d{2}-[01]\d-[0-3]\d$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
export { isYmd };
const ymdOf = (v: string | number): string => (typeof v === "number" ? new Date(v + 9 * 3600000).toISOString().slice(0, 10) : v.length === 7 ? `${v}-01` : v);
// 入社から何か月目か（0 から）。入社日がないときは null
export function monthNo(start: string | undefined, when: string | number): number | null {
  if (!isYmd(start)) return null; const w = ymdOf(when); if (!isYmd(w)) return null;
  return Math.max(0, Math.floor((Date.parse(w + "T00:00:00Z") - Date.parse(start + "T00:00:00Z")) / (30.4 * 86400000)));
}

// 名前と、個人が分かる言葉を外す。機械で外すので、残したあとに人が確かめる
export function maskText(text: string, names: string[]): string {
  let s = String(text || "");
  for (const n of [...new Set(names.map((x) => String(x || "").trim()).filter((x) => x.length >= 2))].sort((a, b) => b.length - a.length)) s = s.split(n).join("（名前）");
  s = s.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "（メール）");
  s = s.replace(/[0-9０-９]+(?:[-－‐ー][0-9０-９]+)+|[0-9０-９]{3,}/g, "＊＊＊");
  return s;
}

export interface RetiredRec {
  label: string; lang: string; startMonth: string; leftMonth: string; months: number | null; reason: Reason;
  ojt: { lesson: string; m: number | null }[];
  lessons: { lesson: string; correct: number; total: number; m: number | null }[];
  interviews: { step: number; m: number | null; done: boolean; note: string }[];
  consults: { m: number | null; cat: string; crisis: string; risk: string }[];
  conds: { m: number | null; a: number[]; talk: boolean }[];
  reports: number[];
  at: number;
}
type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === "number" ? v : 0);
// 消す前の記録から、名前を外した退職者の記録を作る（日付は月まで、入社何か月目で持つ）
export function buildRetired(x: { n: number; member: Row; leftAt: string; reason: Reason; names: string[]; ojt: Row[]; lessons: Row[]; interviews: Row[]; consults: Row[]; conds: Row[]; reports: Row[]; now: number }): RetiredRec {
  const start = isYmd(x.member.startDate) ? (x.member.startDate as string) : undefined;
  const reports = [0, 0, 0, 0, 0, 0, 0, 0]; for (const r of x.reports) { const k = num(r.kind); if (k >= 0 && k < 8) reports[k]++; }
  return {
    label: `退職者${x.n}`, lang: String(x.member.lang || ""), startMonth: start ? start.slice(0, 7) : "", leftMonth: x.leftAt.slice(0, 7), months: monthNo(start, x.leftAt), reason: x.reason,
    ojt: x.ojt.filter((o) => o.level === 3).map((o) => ({ lesson: String(o.lesson || ""), m: monthNo(start, num(o.at)) })),
    lessons: x.lessons.map((l) => ({ lesson: String(l.lesson || ""), correct: num(l.correct), total: num(l.total), m: monthNo(start, num(l.at)) })),
    interviews: x.interviews.map((v) => ({ step: num(v.step), m: monthNo(start, String(v.date || "")), done: v.done === true, note: maskText(String(v.note || ""), x.names).slice(0, 2000) })).sort((a, b) => (a.m ?? 0) - (b.m ?? 0)),
    consults: x.consults.map((c) => ({ m: monthNo(start, num(c.at)), cat: String(c.cat || ""), crisis: String(c.crisis || ""), risk: String(c.risk || "") })),
    conds: x.conds.map((c) => ({ m: monthNo(start, String(c.month || "")), a: Array.isArray(c.a) ? (c.a as unknown[]).map(num) : [], talk: c.talk === true })).sort((a, b) => (a.m ?? 0) - (b.m ?? 0)),
    reports, at: x.now,
  };
}
