// チームのデータ（teams/<チーム>/...）。チームは、1つの職場の外国人スタッフ、日本人スタッフ、現場リーダー、担当者。
// だれが何を読めるかは firebase/firestore.rules の teams の所。
// 役割の名前：mm＝外国人スタッフ（はじめミャンマー語だけだった名残。今はどの言葉の人も mm）、ja＝日本人スタッフ、leader＝現場リーダー、admin＝支配人・人事・教育担当。
import { collection, doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { db } from "./fb";

export type Role = "mm" | "ja" | "leader" | "admin";
export type TrMap = Record<string, { text: string; why?: string; back?: string }>;
export interface Member { id: string; role: Role; nick: string; joinedAt: number; consentAt?: number; lang?: string; ruby?: boolean; }
export interface Rule { id: string; ja: string; why: string; tr: TrMap; checked: Record<string, boolean>; at: number; }
export interface Phrase { id: string; ja: string; tr: TrMap; from: "ja" | "mm"; src?: string; srcLang?: string; checked: Record<string, boolean>; at: number; }
export interface Question { id: string; ruleId: string; text: string; lang: string; ja: string; by: string; at: number; answerJa?: string; answerTr?: TrMap; answeredAt?: number; }
export interface Consult { id: string; text: string; lang: string; ja: string; risk: string; anon: boolean; nick: string; at: number; status: "new" | "done"; }
export interface Mood { id: string; n1: number; n2: number; n3: number; alert: number; }
export interface Trouble { id: string; ruleId: string; what: string; at: number; }
export interface Flag { id: string; kind: "rule" | "phrase"; target: string; lang?: string; at: number; }
export interface AiLog { id: string; kind: string; input: string; output: string; langs: string[]; by: string; at: number; }
export interface Streak { last: string; level: number; lowRun: number; }

export const S = {
  uid: "", role: null as Role | null, team: "", operator: false, loaded: false,
  tab: "", me: null as Member | null, members: [] as Member[], rules: [] as Rule[], phrases: [] as Phrase[], questions: [] as Question[],
  understood: {} as Record<string, Record<string, number>>, consults: [] as Consult[], moods: [] as Mood[], troubles: [] as Trouble[], flags: [] as Flag[],
  aiLogs: [] as AiLog[], streak: null as Streak | null,
};
let rer: () => void = () => {};
export const setRerender = (f: () => void): void => { rer = f; };
export const rerender = (): void => rer();
export const T = (p: string) => `teams/${S.team}/${p}`;
export const col = (p: string) => collection(db, ...(T(p).split("/") as [string]));
export const ref = (p: string) => doc(db, ...(T(p).split("/") as [string]));
export const isStaffSide = (r: Role | null): boolean => r === "ja" || r === "leader" || r === "admin";

// 前の形（ミャンマー語だけの my、whyMy、back、checked が true/false）も読めるようにする
type Raw = Record<string, unknown>;
function normTr(d: Raw): TrMap {
  const tr = { ...((d.tr as TrMap) || {}) };
  if (typeof d.my === "string" && d.my && !tr.my) tr.my = { text: d.my, why: typeof d.whyMy === "string" ? d.whyMy : "", back: typeof d.back === "string" ? d.back : "" };
  return tr;
}
const normChecked = (v: unknown): Record<string, boolean> => (v === true ? { my: true } : v && typeof v === "object" ? (v as Record<string, boolean>) : {});
const normRule = (d: Raw): Rule => ({ ...(d as unknown as Rule), why: String(d.why || ""), tr: normTr(d), checked: normChecked(d.checked) });
const normPhrase = (d: Raw): Phrase => ({ ...(d as unknown as Phrase), tr: normTr(d), checked: normChecked(d.checked) });

let subs: Unsubscribe[] = [];
type Snap = { docs: { id: string; data: () => unknown }[] };
const rows = <X>(s: Snap, f: (d: Raw) => X = (d) => d as X) => s.docs.map((d) => f({ ...(d.data() as Raw), id: d.id })).sort((a, b) => (((a as { at?: number }).at || 0) - ((b as { at?: number }).at || 0)));
export function stopTeam(): void { subs.forEach((u) => u()); subs = []; }
export function watchTeam(): void {
  stopTeam();
  if (!S.team || !S.role) return;
  let first = 0;
  const done = () => { if (++first >= 2) S.loaded = true; rer(); };
  const on = <X>(path: string, set: (v: X[]) => void, f?: (d: Raw) => X) => subs.push(onSnapshot(col(path), (s) => { set(rows<X>(s as never, f)); rer(); }, () => rer()));
  subs.push(onSnapshot(ref(`members/${S.uid}`), (s) => { const d = s as unknown as { exists: () => boolean; data: () => Member }; S.me = d.exists() ? { ...d.data(), id: S.uid } : null; done(); }, () => done()));
  subs.push(onSnapshot(col("rules"), (s) => { S.rules = rows(s as never, normRule); done(); }, () => done()));
  on("phrases", (v: Phrase[]) => { S.phrases = v; }, normPhrase);
  on("questions", (v: Question[]) => { S.questions = v; });
  on("members", (v: Member[]) => { S.members = v; });
  subs.push(onSnapshot(col("understood"), (s) => { const m: Record<string, Record<string, number>> = {}; (s as unknown as Snap).docs.forEach((d) => { m[d.id] = d.data() as Record<string, number>; }); S.understood = m; rer(); }, () => {}));
  if (S.role === "mm") subs.push(onSnapshot(ref(`streaks/${S.uid}`), (s) => { const d = s as unknown as { exists: () => boolean; data: () => Streak }; S.streak = d.exists() ? d.data() : null; rer(); }, () => {}));
  if (S.role === "admin") {
    subs.push(onSnapshot(col("consults"), (s) => { S.consults = rows<Consult>(s as never).reverse(); rer(); }, () => {}));
    on("moods", (v: Mood[]) => { S.moods = v; });
    subs.push(onSnapshot(col("aiLogs"), (s) => { S.aiLogs = rows<AiLog>(s as never).reverse().slice(0, 30); rer(); }, () => {}));
  }
  if (isStaffSide(S.role)) { on("troubles", (v: Trouble[]) => { S.troubles = v; }); on("flags", (v: Flag[]) => { S.flags = v; }); }
}
export const mine = () => S.understood[S.uid] || {};
export const mmMembers = () => S.members.filter((m) => m.role === "mm");
export const understoodCount = (ruleId: string) => mmMembers().filter((m) => S.understood[m.id]?.[ruleId]).length;
// チームの外国人スタッフが使っている言葉（訳す先）。だれもいなければミャンマー語
export function teamLangs(): string[] {
  const set = new Set(mmMembers().map((m) => m.lang || "").filter((c) => c && c !== "ja"));
  return set.size ? [...set] : ["my"];
}
