// 運営者（吉田）が見る、施設ごとのまとめ（24章、25章）。名前は入れない。数だけ。
// 書くのは、その宿の担当者のアプリ（開いているあいだ、数が変わったとき）。lastAt（最後に使った時刻）は、チームのだれのアプリでも1時間に1回まで更新する。
// 読めるのは運営者だけ（glbOps に登録した人）。運営者は、チームの中身（名前、指示書、結果）は読めない。
export interface OpStats {
  name: string; mm: number; ja: number; leader: number; admin: number;
  trialUntil: number; paid: boolean; monitor: boolean; lessonPct: number; okN: number; okTotal: number; unsure: number; lastAt: number; at: number;
}
export const STAT_KEYS = ["name", "mm", "ja", "leader", "admin", "trialUntil", "paid", "monitor", "lessonPct", "okN", "okTotal", "unsure", "lastAt", "at"] as const;
export interface StatSrc {
  name: string; trialUntil?: number; paid?: boolean; monitor?: boolean;
  members: { id: string; role: string }[];
  lessons: number; latestOk: number; // 1人1教材の一番新しい確かめで「伝わった」の数（外国人スタッフだけ）
  today: { ok: number; total: number; unsure: number };
}
const cnt = (ms: StatSrc["members"], r: string) => ms.filter((m) => m.role === r).length;
export function makeStats(s: StatSrc, now: number): OpStats {
  const mm = cnt(s.members, "mm"), all = mm * s.lessons;
  return {
    name: s.name.slice(0, 40), mm, ja: cnt(s.members, "ja"), leader: cnt(s.members, "leader"), admin: cnt(s.members, "admin"),
    trialUntil: typeof s.trialUntil === "number" ? s.trialUntil : 0, paid: !!s.paid, monitor: !!s.monitor,
    lessonPct: all ? Math.min(100, Math.round((s.latestOk / all) * 100)) : 0,
    okN: s.today.ok, okTotal: s.today.total, unsure: s.today.unsure, lastAt: now, at: now,
  };
}
// 書き直しが要るか（時刻のほかの数が変わったか、前に書いてから1時間たったか）
export const HOUR = 3600000;
export function needsPush(prev: OpStats | null, next: OpStats): boolean {
  if (!prev) return true;
  if (next.at - prev.at >= HOUR) return true;
  return STAT_KEYS.some((k) => k !== "at" && k !== "lastAt" && prev[k] !== next[k]);
}
// 運営者の一覧の並び：「分からない」が多い順、そのあと長く使っていない順
export function opOrder(a: OpStats & { id: string }, b: OpStats & { id: string }): number {
  return b.unsure - a.unsure || a.lastAt - b.lastAt || a.name.localeCompare(b.name);
}
