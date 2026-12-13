// お試し（26章）：最初の1か月は無料、外国人スタッフは3人まで。自動で有料にはしない。
// 終わる約1週間前から、担当者（支配人）の画面に「お試しの結果のまとめ」を出す（23章1の7の20）。
// チームの文書 teams/{t} の trialUntil（お試しが終わる時刻）があり、paid（続けると決めた）でなければ、お試し中。
// trialUntil は運営者がチームを作るときに入れる（scripts/team-create.mjs、glbTeamCreate）。前からあるチームには入っていない＝上限なし。
// モニターのチーム（ずっと無料。team-create.mjs --monitor、26章の11）は trialUntil を入れず monitor: true。お試し中ではないので、期限、まとめ、3人の上限は出ない。
export const DAY = 86400000;
export const TRIAL_DAYS = 30, TRIAL_MM = 3, SUMMARY_DAYS = 7;
export interface TeamInfo { name?: string; createdAt?: number; trialUntil?: number; paid?: boolean; monitor?: boolean; test?: boolean; }

export const inTrial = (t: TeamInfo | null | undefined): t is TeamInfo & { trialUntil: number } =>
  !!t && typeof t.trialUntil === "number" && t.trialUntil > 0 && !t.paid;
export const trialStart = (t: TeamInfo & { trialUntil: number }): number => t.trialUntil - TRIAL_DAYS * DAY;
// まとめを出すか：お試し中で、終わる7日前から（終わったあとも、宿が決めるまで出しておく）
export const summaryOpen = (t: TeamInfo | null | undefined, now = Date.now()): boolean => inTrial(t) && now >= t.trialUntil - SUMMARY_DAYS * DAY;
// 終わりまでの日数（終わっていれば0）
export const daysLeft = (t: TeamInfo & { trialUntil: number }, now = Date.now()): number => Math.max(0, Math.ceil((t.trialUntil - now) / DAY));

// 入った順（joinedAt、同じなら id）で数えて、この人が外国人スタッフの4人目より後なら true
export function overTrialLimit(members: { id: string; role: string; joinedAt?: number }[], uid: string): boolean {
  const mm = members.filter((m) => m.role === "mm").sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0) || a.id.localeCompare(b.id));
  return mm.findIndex((m) => m.id === uid) >= TRIAL_MM;
}

// 指示書の結果を、お試しの週ごとにまとめる。at：送った時刻、n：あて先の数、ok：了解、unsure：「分からない」を押した人（あとで了解した人も入る）
export interface SentStat { at: number; n: number; ok: number; unsure: number; }
export interface WeekRow { week: number; sent: number; n: number; ok: number; unsure: number; }
export function weekRows(start: number, stats: SentStat[]): WeekRow[] {
  const rows: WeekRow[] = [];
  for (const s of stats) {
    if (s.at < start || s.n <= 0) continue;
    // 30日＝4週と2日。最後の2日は4週目に入れる
    const week = Math.min(3, Math.floor((s.at - start) / (7 * DAY)));
    let r = rows.find((x) => x.week === week);
    if (!r) { r = { week, sent: 0, n: 0, ok: 0, unsure: 0 }; rows.push(r); }
    r.sent++; r.n += s.n; r.ok += s.ok; r.unsure += s.unsure;
  }
  return rows.sort((a, b) => a.week - b.week);
}
export const pct = (a: number, b: number): number => (b ? Math.round((a / b) * 100) : 0);
