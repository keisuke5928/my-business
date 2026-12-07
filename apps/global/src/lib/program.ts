// 入社90日・1年目の流れ（P0-3）。日付は "YYYY-MM-DD"（日本時間）でそろえる。
import program from "../../config/program.json";

export interface Step { day: number; title: string; interview: boolean; staff: string[]; }
export const STEPS = program.steps as Step[];
export interface Interview { id: string; uid: string; step: number; date: string; done: boolean; note: string; by: string; at: number; }

const DAY = 86400000;
export const isDate = (s: unknown): s is string => typeof s === "string" && /^20\d{2}-[01]\d-[0-3]\d$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
const toMs = (s: string) => Date.parse(s + "T00:00:00Z");
export const addDays = (s: string, n: number): string => new Date(toMs(s) + n * DAY).toISOString().slice(0, 10);
// 入社日を0日目として、何日目か
export const dayNo = (start: string, today: string): number => Math.round((toMs(today) - toMs(start)) / DAY);
// 今の時期（入社日より前なら -1）
export function stepIndex(start: string, today: string): number {
  const d = dayNo(start, today); let k = -1;
  STEPS.forEach((s, i) => { if (s.day <= d) k = i; });
  return k;
}
// 面談の時期が来た（7日前から）のに、まだ終わっていない面談
export interface Due { step: number; title: string; date: string; overdue: boolean; planned?: string; }
export function dueInterviews(start: string, today: string, ivs: Interview[]): Due[] {
  const d = dayNo(start, today);
  return STEPS.filter((s) => s.interview && s.day <= d + 7 && !ivs.some((v) => v.step === s.day && v.done))
    .map((s) => { const plan = ivs.find((v) => v.step === s.day && !v.done); return { step: s.day, title: s.title, date: addDays(start, s.day), overdue: s.day < d - 14 && !plan, planned: plan?.date }; });
}
// 次の面談の予定（終わっていないもので、いちばん早いもの）
export const nextInterview = (ivs: Interview[], today: string): Interview | undefined =>
  ivs.filter((v) => !v.done && v.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
