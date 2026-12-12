// 今日の指示書（23章1）。画面に関係のない決まりだけ（試験で確かめる）。
// 女将や担当者が、時間・場所・仕事をひな形から選ぶ。外国人スタッフは「何時・どこで・何を」を答えてから「了解」を押す。
// 確かめ問題は、同じ仕事で3回続けて1回目で全部正しく答えたら省ける。時間か場所が前とちがうときは、その問いだけ出す。
// 自由文がある指示と、「いつも出す」にした人には、いつも全部出す。1回でもまちがえたら、また毎回出す。

export type Field = "time" | "place" | "task";
export const FIELDS: Field[] = ["time", "place", "task"];
export const SKIP_AFTER = 3;
export const WARN_MIN = 30;
export interface Brief { task: string; place: string; time: string; day: string; }
// 本人の、前の指示書の記録（instrReads のうち、指示書の分）
export interface BriefRead { instr: string; task?: string; place?: string; time?: string; okAt?: number; asked?: string[]; firstOk?: boolean; missed?: string[]; unsureAt?: number; }

export const isTime = (s: unknown): s is string => typeof s === "string" && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s);
export const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
export function cleanBrief(b: unknown): Brief | null {
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  if (typeof o.task !== "string" || !o.task || o.task.length > 20) return null;
  if (typeof o.place !== "string" || !o.place || o.place.length > 60) return null;
  if (!isTime(o.time) || !isDay(o.day)) return null;
  return { task: o.task, place: o.place, time: o.time, day: o.day };
}

// どの問いを出すか。出さないときは []
export function whatToAsk(reads: BriefRead[], b: Brief, instrId: string, hasExtra: boolean, always: boolean): Field[] {
  if (always || hasExtra) return [...FIELDS];
  const same = reads.filter((r) => r.task === b.task && r.okAt && r.instr !== instrId).sort((a, z) => (z.okAt || 0) - (a.okAt || 0));
  let run = 0;
  for (const r of same) {
    const asked = r.asked || [];
    if (asked.length && !r.firstOk) break; // まちがえたところから前は数えない
    if (asked.length === FIELDS.length && r.firstOk) run++;
    if (run >= SKIP_AFTER) break;
  }
  if (run < SKIP_AFTER) return [...FIELDS];
  const prev = same[0], out: Field[] = [];
  if (prev.time !== b.time) out.push("time");
  if (prev.place !== b.place) out.push("place");
  return out;
}

// その場所で選べる仕事（23章1の7の16）。ひな形の場所は tasks のとおり。宿が足した場所（ひな形にない）は全部
export function tasksForPlace(place: string, places: { ja: string; tasks?: string[] }[], all: string[]): string[] {
  const p = places.find((x) => x.ja === place);
  if (!p || !Array.isArray(p.tasks)) return [...all];
  return all.filter((t) => p.tasks!.includes(t));
}

// 送った人に見せる、1人ずつの結果（23章1の3の4「だれがどこで迷ったか」）。評価ではなく、指示の書き方を見直すため
export type Outcome = { kind: "first" | "retry" | "skip" | "unsure" | "none"; missed: Field[] };
export function outcomeOf(r: BriefRead | null | undefined): Outcome {
  const missed = ((r?.missed || []) as string[]).filter((f): f is Field => (FIELDS as string[]).includes(f));
  if (r?.okAt) {
    if (!(r.asked || []).length) return { kind: "skip", missed: [] };
    return r.firstOk === false || missed.length ? { kind: "retry", missed } : { kind: "first", missed: [] };
  }
  return { kind: r?.unsureAt ? "unsure" : "none", missed: [] };
}

// 指示ごとに決まる並び（描き直しても選択肢の順が変わらない）
export function seedOf(s: string): number { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }
function rand(seed: number): () => number { let a = seed || 1; return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 4294967296; }; }
function shuffle<X>(xs: X[], r: () => number): X[] { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
// まちがいの選択肢の時間：1時間前後を先に、だめなら2時間、30分
export function otherTimes(t: string): string[] {
  const m = toMin(t), out: string[] = [];
  for (const d of [60, -60, 120, -120, 30, -30, 90, -90]) { const x = m + d; if (x >= 0 && x < 24 * 60 && out.length < 2) out.push(toTime(x)); }
  return out;
}
export interface Check { field: Field; choices: string[]; answer: number; }
// 問いを作る。places と tasks は、選べる一覧（正しいものを含んでよい）。まちがいの選択肢が2つそろわない問いは作らない
export function buildChecks(b: Brief, fields: Field[], places: string[], tasks: string[], id: string): Check[] {
  const r = rand(seedOf(id)), out: Check[] = [];
  for (const f of fields) {
    const right = f === "time" ? b.time : f === "place" ? b.place : b.task;
    const pool = f === "time" ? otherTimes(b.time) : shuffle([...new Set(f === "place" ? places : tasks)].filter((x) => x !== right), r).slice(0, 2);
    if (pool.length < 2) continue;
    const choices = shuffle([right, ...pool], r);
    out.push({ field: f, choices, answer: choices.indexOf(right) });
  }
  return out;
}
// 答え合わせ。picks は問いの順。まちがえた問いの番号を返す
export const wrongOf = (checks: Check[], picks: (number | undefined)[]): number[] => checks.map((c, i) => (picks[i] === c.answer ? -1 : i)).filter((i) => i >= 0);

// 指示の時刻（端末の時計で、その日の何時）
export function dueAt(b: Brief): number { const [y, mo, d] = b.day.split("-").map(Number); const m = toMin(b.time); return new Date(y, mo - 1, d, Math.floor(m / 60), m % 60).getTime(); }
// 30分前から指示の時刻までに、まだ「了解」がない人がいるか（そのあとは出さない。時刻を過ぎたら現場で直接たしかめるため）
export function lateWarn(b: Brief, now: number, notOk: number): boolean { const t = dueAt(b); return notOk > 0 && now >= t - WARN_MIN * 60000 && now < t; }
