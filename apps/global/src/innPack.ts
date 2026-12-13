// 宿ごとの差（宿名、その宿だけの教材、汎用の教材に「この宿では」と書きたすこと、その訳）。
// 中身はリポジトリに入れない。入れ方は2つ：
//   1. 本番：チームごとに teams/<チーム>/settings/pack に置く（運営者が scripts/team-pack.mjs で入れる。読めるのはそのチームの人だけ。27章の5）
//   2. 見本版：作るときに INN_PACK=<ファイルのパス> を渡す
// どちらもなければ空で、汎用版のまま。チームの宿パックがあれば、そちらを使う。
// 宿ごとの教材の id は "inn-" で始める（汎用の教材と混ざらないように）。訳はどれも未確認として出す。
import type { LessonSrc, LessonText } from "./lib/ai";
import base from "../config/lessons.json";

type TrEntry = LessonText & { ver: number };
export interface InnPack {
  inn: string;
  checked: boolean;
  lessons: LessonSrc[];
  adds: Record<string, string>; // 汎用の教材の id → 「この宿では」の一文（やさしい日本語、ふりがなの印つき）
  tr: Record<string, Record<string, TrEntry>>; // 言葉 → 宿ごとの教材の id → 訳
  addsTr: Record<string, Record<string, string>>; // 言葉 → 汎用の教材の id → 書きたすことの訳
}
const EMPTY: InnPack = { inn: "", checked: false, lessons: [], adds: {}, tr: {}, addsTr: {} };
const isStr = (x: unknown): x is string => typeof x === "string" && x.trim().length > 0;
const strs = (x: unknown): x is string[] => Array.isArray(x) && x.length > 0 && x.every(isStr);
function okLesson(x: unknown): x is LessonSrc {
  const l = (x || {}) as Record<string, unknown>;
  return isStr(l.id) && l.id.startsWith("inn-") && typeof l.ver === "number" && isStr(l.icon) && isStr(l.title) && isStr(l.goal) && strs(l.steps) && strs(l.ok) && strs(l.ng)
    && isStr(l.why) && isStr(l.phrase) && Array.isArray(l.quiz) && l.quiz.length > 0
    && l.quiz.every((q: { q?: unknown; choices?: unknown; answer?: unknown }) => isStr(q.q) && strs(q.choices) && typeof q.answer === "number" && q.answer >= 0 && q.answer < (q.choices as string[]).length);
}
const strMap = (x: unknown): Record<string, string> => Object.fromEntries(Object.entries((x && typeof x === "object" ? x : {}) as Record<string, unknown>).filter(([, v]) => isStr(v))) as Record<string, string>;
// 形の合わないところは捨てる（ファイルの書きまちがいで画面がこわれないように）
export function normPack(raw: unknown): InnPack {
  if (!raw || typeof raw !== "object") return EMPTY;
  const r = raw as Record<string, unknown>;
  const lessons = (Array.isArray(r.lessons) ? r.lessons : []).filter(okLesson);
  const ids = new Set(lessons.map((l) => l.id));
  const baseIds = new Set((base.lessons as { id: string }[]).map((l) => l.id));
  const adds = Object.fromEntries(Object.entries(strMap(r.adds)).filter(([k]) => baseIds.has(k)));
  const tr: InnPack["tr"] = {}, addsTr: InnPack["addsTr"] = {};
  for (const [lang, m] of Object.entries((r.tr && typeof r.tr === "object" ? r.tr : {}) as Record<string, Record<string, TrEntry>>))
    tr[lang] = Object.fromEntries(Object.entries(m || {}).filter(([k, v]) => ids.has(k) && v && typeof v === "object" && typeof v.ver === "number"));
  for (const [lang, m] of Object.entries((r.addsTr && typeof r.addsTr === "object" ? r.addsTr : {}) as Record<string, unknown>))
    addsTr[lang] = Object.fromEntries(Object.entries(strMap(m)).filter(([k]) => k in adds));
  return { inn: isStr(r.inn) ? r.inn.trim().slice(0, 60) : "", checked: r.checked === true, lessons, adds, tr, addsTr };
}

const BUILT: InnPack = normPack(typeof __INN_PACK__ === "undefined" ? null : __INN_PACK__);
const join = (p: InnPack): LessonSrc[] => [...p.lessons, ...(base.lessons as LessonSrc[])];
// 下の2つは、チームの宿パックを読んだら入れかわる（import した側にもそのまま伝わる）
export let PACK: InnPack = BUILT;
// 宿ごとの教材を先に、汎用の10本をあとに
export let ALL_LESSONS: LessonSrc[] = join(BUILT);
let lastRaw = "";
// チームの宿パック（teams/<チーム>/settings/pack の中身）を使う。null や形の合わないものなら、作ったときの形（見本版の INN_PACK か空）に戻す。
// 変わったら true
export function setTeamPack(raw: unknown): boolean {
  const key = raw && typeof raw === "object" ? JSON.stringify(raw) : "";
  if (key === lastRaw) return false;
  lastRaw = key;
  const p = normPack(raw);
  PACK = p.inn && p.lessons.length ? p : BUILT;
  ALL_LESSONS = join(PACK);
  return true;
}
export const isInnLesson = (id: string): boolean => PACK.lessons.some((l) => l.id === id);
export function innLessonTr(id: string, lang: string, ver: number): LessonText | null {
  const d = PACK.tr[lang]?.[id];
  return d && d.ver === ver ? d : null;
}
export const innAdd = (id: string): string => PACK.adds[id] || "";
export const innAddTr = (id: string, lang: string): string => PACK.addsTr[lang]?.[id] || "";
