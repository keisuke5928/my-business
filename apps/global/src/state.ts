// チームのデータ（teams/<チーム>/...）。チームは、1つの職場の外国人スタッフと日本人スタッフと担当者。
// だれが何を読めるかは firebase/firestore.rules の teams の所。
import { collection, doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { db } from "./fb";

export type Role = "mm" | "ja" | "admin";
export interface Member { id: string; role: Role; nick: string; joinedAt: number; consentAt?: number; }
export interface Rule { id: string; ja: string; why: string; my: string; whyMy: string; back: string; checked: boolean; at: number; }
export interface Phrase { id: string; ja: string; my: string; back: string; from: "ja" | "mm"; checked: boolean; at: number; }
export interface Question { id: string; ruleId: string; my: string; ja: string; by: string; at: number; answerJa?: string; answerMy?: string; answerBack?: string; answeredAt?: number; }
export interface Consult { id: string; my: string; ja: string; risk: string; anon: boolean; nick: string; at: number; status: "new" | "done"; }
export interface Mood { id: string; n1: number; n2: number; n3: number; alert: number; }
export interface Trouble { id: string; ruleId: string; what: string; at: number; }
export interface Flag { id: string; kind: "rule" | "phrase"; target: string; at: number; }
export interface Streak { last: string; level: number; lowRun: number; }

export const S = {
  uid: "", role: null as Role | null, team: "", operator: false, loaded: false,
  tab: "", me: null as Member | null, members: [] as Member[], rules: [] as Rule[], phrases: [] as Phrase[], questions: [] as Question[],
  understood: {} as Record<string, Record<string, number>>, consults: [] as Consult[], moods: [] as Mood[], troubles: [] as Trouble[], flags: [] as Flag[],
  streak: null as Streak | null,
};
let rer: () => void = () => {};
export const setRerender = (f: () => void): void => { rer = f; };
export const rerender = (): void => rer();
export const T = (p: string) => `teams/${S.team}/${p}`;
export const col = (p: string) => collection(db, ...(T(p).split("/") as [string]));
export const ref = (p: string) => doc(db, ...(T(p).split("/") as [string]));

let subs: Unsubscribe[] = [];
type Snap = { docs: { id: string; data: () => unknown }[] };
const rows = <X>(s: Snap) => s.docs.map((d) => ({ ...(d.data() as object), id: d.id }) as X).sort((a, b) => ((a as { at?: number }).at || 0) - ((b as { at?: number }).at || 0));
export function stopTeam(): void { subs.forEach((u) => u()); subs = []; }
export function watchTeam(): void {
  stopTeam();
  if (!S.team || !S.role) return;
  let first = 0; const need = 2;
  const done = () => { if (++first >= need) S.loaded = true; rer(); };
  const on = (path: string, set: (v: never) => void) => subs.push(onSnapshot(col(path), (s) => { set(rows(s as never) as never); rer(); }, () => rer()));
  subs.push(onSnapshot(ref(`members/${S.uid}`), (s) => { const d = (s as unknown as { exists: () => boolean; data: () => Member }); S.me = d.exists() ? { ...d.data(), id: S.uid } : null; done(); }, () => done()));
  subs.push(onSnapshot(col("rules"), (s) => { S.rules = rows(s as never); done(); }, () => done()));
  on("phrases", (v) => { S.phrases = v; });
  on("questions", (v) => { S.questions = v; });
  on("members", (v) => { S.members = v; });
  subs.push(onSnapshot(col("understood"), (s) => { const m: Record<string, Record<string, number>> = {}; (s as unknown as Snap).docs.forEach((d) => { m[d.id] = d.data() as Record<string, number>; }); S.understood = m; rer(); }, () => {}));
  if (S.role === "mm") subs.push(onSnapshot(ref(`streaks/${S.uid}`), (s) => { const d = s as unknown as { exists: () => boolean; data: () => Streak }; S.streak = d.exists() ? d.data() : null; rer(); }, () => {}));
  if (S.role === "admin") {
    subs.push(onSnapshot(col("consults"), (s) => { S.consults = rows<Consult>(s as never).reverse(); rer(); }, () => {}));
    subs.push(onSnapshot(col("moods"), (s) => { S.moods = rows<Mood>(s as never); rer(); }, () => {}));
  }
  if (S.role !== "mm") { on("troubles", (v) => { S.troubles = v; }); on("flags", (v) => { S.flags = v; }); }
}
export const mine = () => S.understood[S.uid] || {};
export const mmMembers = () => S.members.filter((m) => m.role === "mm");
export const understoodCount = (ruleId: string) => mmMembers().filter((m) => S.understood[m.id]?.[ruleId]).length;
