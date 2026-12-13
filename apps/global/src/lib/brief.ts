// 今日の指示書（23章1）。画面に関係のない決まりだけ（試験で確かめる）。
// 女将や担当者が、時間・場所・仕事をひな形から選ぶ。外国人スタッフは指示を見て「了解」を押す（答え合わせはしない。23章1の7の17）。

export const WARN_MIN = 30;
export interface Brief { task: string; place: string; time: string; day: string; }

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

// その場所で選べる仕事（23章1の7の16）。ひな形の場所は tasks のとおり。宿が足した場所（ひな形にない）は全部
export function tasksForPlace(place: string, places: { ja: string; tasks?: string[] }[], all: string[]): string[] {
  const p = places.find((x) => x.ja === place);
  if (!p || !Array.isArray(p.tasks)) return [...all];
  return all.filter((t) => p.tasks!.includes(t));
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
// 指示の時刻（端末の時計で、その日の何時）
export function dueAt(b: Brief): number { const [y, mo, d] = b.day.split("-").map(Number); const m = toMin(b.time); return new Date(y, mo - 1, d, Math.floor(m / 60), m % 60).getTime(); }
// 30分前から指示の時刻までに、まだ「了解」がない人がいるか（そのあとは出さない。時刻を過ぎたら現場で直接たしかめるため）
export function lateWarn(b: Brief, now: number, notOk: number): boolean { const t = dueAt(b); return notOk > 0 && now >= t - WARN_MIN * 60000 && now < t; }

// 宿が足した場所と仕事（23章1の7の21）。teams/{t}/briefItems/{id}。足すのは担当者と現場リーダー、直す・消すは担当者だけ。
// 仕事の places は、その仕事を出す場所（空なら全部の場所）。消すときは off にする（前に送った指示書の名前が残るように）
export interface BriefItem { id: string; kind: "place" | "task"; ja: string; places: string[]; tr: Record<string, string>; checked: Record<string, boolean>; off?: boolean; by: string; at: number; }
export const ITEM_MAX = 30;
export const activeItems = (items: BriefItem[], kind: BriefItem["kind"]): BriefItem[] => items.filter((x) => x.kind === kind && !x.off);
// 名前の形：1〜30文字。お客様の名前や部屋番号は書かない（画面で伝える）
export const itemNameOk = (s: string): boolean => s.trim().length > 0 && s.trim().length <= ITEM_MAX;
// その場所で選べる仕事：宿が足した仕事（その場所に出すもの）を先に、そのあとにひな形の仕事
export function tasksWithItems(place: string, base: string[], items: BriefItem[]): string[] {
  const own = activeItems(items, "task").filter((x) => !x.places.length || x.places.includes(place)).map((x) => x.id);
  return [...own, ...base.filter((id) => !own.includes(id))];
}

// 「分からない」が、まだ片づいていないか。了解のあとに「やっぱり分からない」を押したときも数える（23章1の7の24）
export const isUnsure = (r: { okAt?: number; unsureAt?: number } | undefined | null): boolean =>
  !!r?.unsureAt && (!r.okAt || r.unsureAt > r.okAt);
// 了解しているか（「やっぱり分からない」のあとは、もう一度「了解」を押すまで了解に数えない）
export const isOk = (r: { okAt?: number; unsureAt?: number } | undefined | null): boolean => !!r?.okAt && !isUnsure(r);
// 時間の初期値：今から次の30分の区切り（5:00〜23:30 の中に収める）
export function nextSlot(now: Date): string {
  const m = now.getHours() * 60 + now.getMinutes(), s = Math.min(Math.max(Math.ceil(m / 30) * 30, 5 * 60), 23 * 60 + 30);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${s % 60 ? "30" : "00"}`;
}
// 仕事の名前に場所の名前が入っているとき（「客室」と「客室の掃除」）は、場所を重ねて出さない
export function placeAndTask(place: string, task: string): string {
  const p = place.replace(/\{[^}]*\}/g, "").trim(), tk = task.replace(/\{[^}]*\}/g, "").replace(/\s+/g, "");
  return p && tk.includes(p.replace(/\s+/g, "")) ? task : `${place}　${task}`;
}
