// チームのデータ（teams/<チーム>/...）。チームは、1つの職場の外国人スタッフ、日本人スタッフ、現場リーダー、担当者。
// だれが何を読めるかは firebase/firestore.rules の teams の所。
// 役割の名前：mm＝外国人スタッフ（はじめミャンマー語だけだった名残。今はどの言葉の人も mm）、ja＝日本人スタッフ、leader＝現場リーダー、admin＝支配人・人事・教育担当。
import type { RetiredRec } from "./lib/retire";
import { collection, doc, onSnapshot, query, where, type Unsubscribe } from "firebase/firestore";
import type { LessonText, QuizItem } from "./lib/ai";
import type { Interview } from "./lib/program";
import type { Brief } from "./lib/brief";
import type { Fix, RuleHist, Way } from "./lib/fixes";
import { db } from "./fb";
import { setTeamPack } from "./innPack";
import type { TeamInfo } from "./lib/trial";
import type { Video } from "./lib/video";
import type { BriefItem } from "./lib/brief";

export type Role = "mm" | "ja" | "leader" | "admin";
export type TrMap = Record<string, { text: string; why?: string; back?: string }>;
// startDate は入社日（"YYYY-MM-DD"）。担当者が入れる。入社90日・1年目の流れに使う
export interface Member { id: string; role: Role; nick: string; joinedAt: number; consentAt?: number; lang?: string; ruby?: boolean; startDate?: string; }
// chAt：決まりを直した時刻（みんなで育てるマニュアル、23章2）。「わかった」がこれより前なら、もう一度読んでもらう
export interface Rule { id: string; ja: string; why: string; tr: TrMap; checked: Record<string, boolean>; at: number; src?: string; page?: number; chAt?: number; }
export interface Phrase { id: string; ja: string; tr: TrMap; from: "ja" | "mm"; src?: string; srcLang?: string; checked: Record<string, boolean>; at: number; page?: number; }
export interface Question { id: string; ruleId: string; text: string; lang: string; ja: string; by: string; at: number; answerJa?: string; answerTr?: TrMap; answeredAt?: number; }
export interface Consult { id: string; text: string; lang: string; ja: string; risk: string; anon: boolean; nick: string; at: number; status: "new" | "done"; cat?: string; crisis?: string; }
export interface Mood { id: string; n1: number; n2: number; n3: number; alert: number; }
export interface Trouble { id: string; ruleId: string; what: string; at: number; }
export interface Flag { id: string; kind: "rule" | "phrase"; target: string; lang?: string; at: number; }
export interface AiLog { id: string; kind: string; input: string; output: string; langs: string[]; by: string; at: number; }
// 指示：日本の側が送る。to は "all"（外国人スタッフ全員）か、1人の uid。easy はふりがなの印（漢字{よみ}）つき
export interface Instruction { id: string; ja: string; easy: string; level: string; tr: Record<string, { text: string; back: string }>; quiz: QuizItem[]; danger: string; to: string; by: string; at: number; brief?: Brief; extra?: string; toList?: string[]; }
// あて先：to が "all"（外国人スタッフ全員）、1人の uid、または "list"（何人か選んだとき。toList に uid を入れる）
// 今日の指示書（23章1）の設定。places：宿が足した場所の名前。always：確かめ問題をいつも出す人の uid
export interface BriefSet { places?: string[]; always?: string[]; by?: string; at?: number; }
// 指示を読んだ記録。id は「指示のid_本人のuid」。sender は送った人（現場リーダーが自分の指示の結果を見るため）
export interface InstrRead { id: string; instr: string; uid: string; sender: string; seenAt?: number; okAt?: number; picks?: number[]; correct?: number; total?: number; unsureAt?: number; firstOk?: boolean; asked?: string[]; missed?: string[]; task?: string; place?: string; time?: string; }
// 教材（P0-2）。id は「教材のid_本人のuid」。クイズの結果は本人が書く。OJT（1見た、2一緒にやった、3一人でできた）は現場リーダーと担当者が書く
// ja：1回目（日本語だけ）の答え、own：2回目（本人の言葉）の答え（-1 は「わかりません」）。cat：伝わったか（lib/understand.ts）
export interface LessonResult { id: string; uid: string; lesson: string; correct: number; total: number; at: number; ja?: number[]; own?: number[]; lang?: string; cat?: string }
export interface Ojt { id: string; uid: string; lesson: string; level: 1 | 2 | 3; by: string; at: number; }
// 本人の見立て（1△まだ不安、2○だいたい、3◎1人でできる。23章8の1）。本人が書く。読めるのは本人と担当者。評価には使わない
export interface SelfRate { id: string; uid: string; lesson: string; level: 1 | 2 | 3; at: number; }
export interface Streak { last: string; level: number; lowRun: number; }
// 月1回のコンディション（P0-3）。本人だけが読める。担当者は人数（CondStat）だけ。名前つきは本人が同意したときだけ、サーバー（glbCondNamed）を通して見る
export interface Condition { id: string; uid: string; month: string; a: number[]; talk: boolean; low: boolean; worse: boolean; at: number; }
export interface CondStat { id: string; month: string; answered: number; low: number; worse: number; talk: number; follow: number; q1?: number[]; q2?: number[]; q3?: number[]; q4?: number[]; }
// 本人の、目的ごとの同意（いつでも取り消せる）。condName：コンディションを名前つきで担当者に見せてよい
// visaExp：在留期限（日だけ。カードの番号は持たない）。visaShare：担当者にも知らせる（visas/{uid} に写す）
export interface Priv { condName?: boolean; visaExp?: string; visaShare?: boolean; at?: number; }
// 地域生活ガイド（P1-7）：担当者が入れる、まわりの公共の場所やだれでも使える店。kind は PLACE_KINDS の1つ
export const PLACE_KINDS = ["hospital", "city", "shop", "station", "bank", "other"] as const;
export interface Place { id: string; kind: string; name: string; tel: string; hours: string; note: string; url: string; by: string; at: number; }
export type Retired = RetiredRec & { id: string };
export interface Visa { id: string; exp: string; at: number; }
// だれが、いつ、何を見たか（相談、コンディション、面談の記録）
// チームの設定（P0-4）。support：宿が登録した登録支援機関。payslip：担当者が給与明細ガイドのどの版を確かめたか
export interface Support { name?: string; tel?: string; url?: string; note?: string; by?: string; at?: number; }
export interface PayOk { ver?: number; by?: string; at?: number; }
// キャリア（P1-8）：担当者が書く説明（日本語）と、AIの訳（言葉ごと。未確認）
export interface Career { text?: string; url?: string; tr?: Record<string, { text: string; back: string }>; by?: string; at?: number; }
// 報連相（P1-5）：外国人スタッフが、決まった6つのボタンで日本の側に伝える。kind は 0〜5（lang の hrs の順）
export interface Report { id: string; kind: number; by: string; at: number; seenAt?: number; seenBy?: string; }
export interface AccessLog { id: string; what: string; target: string; by: string; at: number; n?: number; }

export const S = {
  uid: "", role: null as Role | null, team: "", operator: false, loaded: false,
  tab: "", me: null as Member | null, members: [] as Member[], rules: [] as Rule[], phrases: [] as Phrase[], questions: [] as Question[],
  understood: {} as Record<string, Record<string, number>>, consults: [] as Consult[], moods: [] as Mood[], troubles: [] as Trouble[], flags: [] as Flag[],
  aiLogs: [] as AiLog[], streak: null as Streak | null, instrs: [] as Instruction[], instrReads: [] as InstrRead[],
  lessonRes: [] as LessonResult[], ojt: [] as Ojt[], selfs: [] as SelfRate[], lessonTr: {} as Record<string, LessonText>,
  conds: [] as Condition[], condStats: [] as CondStat[], priv: null as Priv | null, interviews: [] as Interview[], accessLogs: [] as AccessLog[],
  support: null as Support | null, payOk: null as PayOk | null, reports: [] as Report[], visas: [] as Visa[], places: [] as Place[], career: null as Career | null, briefSet: null as BriefSet | null, retired: [] as Retired[],
  fixes: [] as Fix[], ways: [] as Way[], ruleHist: [] as RuleHist[],
  // チームの文書（名前、お試しが終わる時刻 trialUntil、続けると決めた paid）。26章
  teamInfo: null as TeamInfo | null,
  // 手本の動画（YouTube の限定公開のID。23章の機能候補⑤）
  videos: [] as Video[],
  briefItems: [] as BriefItem[],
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
// チームを離れたら、宿パックも作ったときの形に戻す（ほかのチームの教材を出さない）
export function stopTeam(): void { subs.forEach((u) => u()); subs = []; setTeamPack(null); }
export function watchTeam(): void {
  stopTeam();
  if (!S.team || !S.role) return;
  let first = 0;
  const done = () => { if (++first >= 2) S.loaded = true; rer(); };
  const on = <X>(path: string, set: (v: X[]) => void, f?: (d: Raw) => X) => subs.push(onSnapshot(col(path), (s) => { set(rows<X>(s as never, f)); rer(); }, () => rer()));
  // チームの文書（名前、お試し、テスト用の印）。みんな読める（決まりで gIn）
  subs.push(onSnapshot(doc(db, "teams", S.team), (s) => { const d = s as unknown as { exists: () => boolean; data: () => TeamInfo }; S.teamInfo = d.exists() ? d.data() : null; rer(); }, () => {}));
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
  // 指示：外国人スタッフは自分あて（全員あてと本人あて）。日本人スタッフは自分が送ったもの。担当者と現場リーダーは全部
  const qOn = <X>(qs: ReturnType<typeof query>[], set: (v: X[]) => void) => { const got: X[][] = qs.map(() => []);
    qs.forEach((q, i) => subs.push(onSnapshot(q, (s) => { got[i] = rows<X>(s as never); set(got.flat().sort((a, b) => ((a as { at?: number }).at || 0) - ((b as { at?: number }).at || 0))); rer(); }, () => {}))); };
  const ic = col("instructions"), rc = col("instrReads");
  if (S.role === "mm") { qOn<Instruction>([query(ic, where("to", "==", "all")), query(ic, where("to", "==", S.uid)), query(ic, where("toList", "array-contains", S.uid))], (v) => { S.instrs = v; }); qOn<InstrRead>([query(rc, where("uid", "==", S.uid))], (v) => { S.instrReads = v; }); }
  // 担当者と現場リーダーは、だれが送った指示も、その了解と「分からない」も見る（23章1：「分からない」は女将・リーダーにすぐ知らせる）
  else if (S.role === "admin" || S.role === "leader") { qOn<Instruction>([query(ic)], (v) => { S.instrs = v; }); qOn<InstrRead>([query(rc)], (v) => { S.instrReads = v; }); }
  else qOn<Instruction>([query(ic, where("by", "==", S.uid))], (v) => { S.instrs = v; });
  // 教材：結果とOJTは、本人の分だけ（現場リーダーと担当者は全員分）。訳はチームで使い回す
  const lr = col("lessonResults"), oc = col("ojt"), lead = S.role === "leader" || S.role === "admin";
  qOn<LessonResult>([lead ? query(lr) : query(lr, where("uid", "==", S.uid))], (v) => { S.lessonRes = v; });
  qOn<Ojt>([lead ? query(oc) : query(oc, where("uid", "==", S.uid))], (v) => { S.ojt = v; });
  if (S.role === "mm" || S.role === "admin") qOn<SelfRate>([S.role === "admin" ? query(col("selfs")) : query(col("selfs"), where("uid", "==", S.uid))], (v) => { S.selfs = v; });
  subs.push(onSnapshot(col("lessonTr"), (s) => { const m: Record<string, LessonText> = {}; (s as unknown as Snap).docs.forEach((d) => { m[d.id] = d.data() as LessonText; }); S.lessonTr = m; rer(); }, () => {}));
  // コンディション、同意、面談（P0-3）。現場リーダーと日本人スタッフは読まない
  if (S.role === "mm") {
    qOn<Condition>([query(col("conditions"), where("uid", "==", S.uid))], (v) => { S.conds = v; });
    subs.push(onSnapshot(ref(`private/${S.uid}`), (s) => { const d = s as unknown as { exists: () => boolean; data: () => Priv }; S.priv = d.exists() ? d.data() : {}; rer(); }, () => {}));
    qOn<Interview>([query(col("interviews"), where("uid", "==", S.uid))], (v) => { S.interviews = v; });
  }
  if (S.role === "admin") {
    on("conditionStats", (v: CondStat[]) => { S.condStats = v.sort((a, b) => a.id.localeCompare(b.id)); });
    on("interviews", (v: Interview[]) => { S.interviews = v; });
    on("visas", (v: Visa[]) => { S.visas = v; });
    on("retired", (v: Retired[]) => { S.retired = v; });
    subs.push(onSnapshot(col("accessLogs"), (s) => { S.accessLogs = rows<AccessLog>(s as never).reverse().slice(0, 20); rer(); }, () => {}));
  }
  // 報連相：本人は自分の分。日本の側は、この2日の分
  qOn<Report>([S.role === "mm" ? query(col("reports"), where("by", "==", S.uid)) : query(col("reports"), where("at", ">=", Date.now() - 2 * 86400000))], (v) => { S.reports = v; });
  on("places", (v: Place[]) => { S.places = v; });
  // 設定（チームの人が読む。書くのは担当者）
  subs.push(onSnapshot(col("settings"), (s) => { const m: Record<string, unknown> = {}; (s as unknown as Snap).docs.forEach((d) => { m[d.id] = d.data(); }); S.briefSet = (m.brief as BriefSet) || null; S.support = (m.support as Support) || null; S.payOk = (m.payslip as PayOk) || null; S.career = (m.career as Career) || null; setTeamPack(m.pack ?? null); rer(); }, () => {}));
  // みんなで育てるマニュアル（23章2）：直しは、出した本人と、リーダー・担当者が読む。宿のやり方はチーム全員
  qOn<Fix>([lead ? query(col("fixes")) : query(col("fixes"), where("by", "==", S.uid))], (v) => { S.fixes = v; });
  on("ways", (v: Way[]) => { S.ways = v; });
  on("videos", (v: Video[]) => { S.videos = v; });
  on("briefItems", (v: BriefItem[]) => { S.briefItems = v; }, (d) => ({ ...(d as unknown as BriefItem), places: Array.isArray(d.places) ? (d.places as string[]) : [], tr: (d.tr as Record<string, string>) || {}, checked: (d.checked as Record<string, boolean>) || {} }));
  if (isStaffSide(S.role)) on("ruleHist", (v: RuleHist[]) => { S.ruleHist = v; });
  if (isStaffSide(S.role)) { on("troubles", (v: Trouble[]) => { S.troubles = v; }); on("flags", (v: Flag[]) => { S.flags = v; }); }
}
// 指示のあて先の外国人スタッフ（1人ずつに了解の印、確かめ問題、未了解の知らせがつく）
export const recipientsOf = (x: { to: string; toList?: string[] }): string[] => (x.to === "all" ? mmMembers().map((m) => m.id) : x.to === "list" ? [...new Set((x.toList || []).filter((u) => typeof u === "string" && u))] : [x.to]);
export const readOf = (instrId: string, uid = S.uid): InstrRead | undefined => S.instrReads.find((r) => r.instr === instrId && r.uid === uid);
export const mine = () => S.understood[S.uid] || {};
export const mmMembers = () => S.members.filter((m) => m.role === "mm");
export const understoodCount = (ruleId: string) => mmMembers().filter((m) => S.understood[m.id]?.[ruleId]).length;
// チームの外国人スタッフが使っている言葉（訳す先）。だれもいなければミャンマー語
export function teamLangs(): string[] {
  const set = new Set(mmMembers().map((m) => m.lang || "").filter((c) => c && c !== "ja"));
  return set.size ? [...set] : ["my"];
}
