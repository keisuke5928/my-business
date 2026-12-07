// チームの決まりごと（サーバーと見本版で同じものを使う）。
export interface Streak { last: string; level: number; lowRun: number; }
// 気分：「よくない」(1) が何回続けて出たか。休みの日があるので、日付ではなく、答えた回で数える。
export function nextStreak(prev: Streak | null, day: string, level: number): Streak | null {
  if (![1, 2, 3].includes(level)) return null;
  if (prev && prev.last === day) return null; // 1日1回
  return { last: day, level, lowRun: level === 1 ? (prev?.lowRun || 0) + 1 : 0 };
}
// その日の人数に足す（だれの気分かは残さない）
export function moodPatch(cur: Record<string, number> | null, day: string, s: Streak): Record<string, number | string> {
  const c = cur || {};
  return { day, n1: (c.n1 || 0) + (s.level === 1 ? 1 : 0), n2: (c.n2 || 0) + (s.level === 2 ? 1 : 0), n3: (c.n3 || 0) + (s.level === 3 ? 1 : 0), alert: (c.alert || 0) + (s.lowRun >= 2 ? 1 : 0) };
}
// チームに入るコード（見まちがえやすい 0/O、1/I/L は使わない）
const CH = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function makeCode(rand: (n: number) => Uint8Array): string { const b = rand(8); let s = ""; for (let i = 0; i < 8; i++) s += CH[b[i] % CH.length]; return `${s.slice(0, 4)}-${s.slice(4)}`; }
export const ROLES = ["mm", "ja", "leader", "admin"] as const;
// 日本人の側（決まりを足す、質問に答える、すれちがいを残す）
export const STAFF_SIDE = ["ja", "leader", "admin"];
// 本人の言葉の訳を、1回で足す数の上限
export const FILL_MAX = 30;
export const LIMITS = { aiPerDay: 80, consultsPerDay: 10 };

// ---------- 月1回のコンディション（P0-3） ----------
// 4問。答えは 3＝よい、2＝ふつう、1＝よくない。担当者には人数だけを見せる（名前は本人が同意したときだけ）。
export const COND_QS = 4;
export const jstDay = (ms: number): string => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
export const monthOf = (ms: number): string => jstDay(ms).slice(0, 7);
export function prevMonth(m: string): string { const [y, mo] = m.split("-").map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`; }
export function cleanAnswers(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length !== COND_QS) return null;
  const a = v.map(Number); return a.every((x) => [1, 2, 3].includes(x)) ? a : null;
}
export interface CondFlags { low: boolean; worse: boolean; talk: boolean; }
// 支えが要りそうか：「よくない」が1つでもある、先月より合計が2以上下がった、本人が話したいと言った
export function condFlags(a: number[], prev: number[] | null, talk: boolean): CondFlags {
  const sum = (x: number[]) => x.reduce((s, n) => s + n, 0);
  return { low: a.includes(1), worse: !!prev && prev.length === a.length && sum(a) <= sum(prev) - 2, talk };
}
export const needsFollow = (f: CondFlags): boolean => f.low || f.worse || f.talk;
// その月の人数に足す（だれの答えかは残さない）
export type CondStats = { month: string; answered: number; low: number; worse: number; talk: number; follow: number } & Record<string, unknown>;
export function condPatch(cur: Record<string, unknown> | null, month: string, a: number[], f: CondFlags): CondStats {
  const c = (cur || {}) as Record<string, unknown>, n = (k: string) => Number(c[k] || 0);
  const out: CondStats = { month, answered: n("answered") + 1, low: n("low") + +f.low, worse: n("worse") + +f.worse, talk: n("talk") + +f.talk, follow: n("follow") + +needsFollow(f) };
  for (let i = 0; i < COND_QS; i++) { const k = `q${i + 1}`, old = Array.isArray(c[k]) ? (c[k] as number[]) : [0, 0, 0]; out[k] = [1, 2, 3].map((lv, j) => (old[j] || 0) + (a[i] === lv ? 1 : 0)); }
  return out;
}
