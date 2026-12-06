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
