// 見本版：firebase/functions の代わり。本番のサーバー（firebase/functions-global）と同じ決まりで、この端末の中で動かす。
// AIは、Claudeのアプリの「sample」で本物のClaudeを使う。使えないときは、例の言い方のミャンマー語訳を使い、なければ見本の印をつけて返す。
import { store } from "../../note/demo/store";
import { getAuth } from "./auth";
import { prompt, userText, clean, cleanLangs, cleanLevel, langName, sampleInstr, lessonPlain, lessonPrompt, cleanLessonTr, sampleLessonTr, LANGS, type AiKind, type LessonSrc } from "../src/lib/ai";
import lessonsCfg from "../config/lessons.json";
import { dangerKind } from "../src/lib/danger";
import { cleanCat, crisisKind } from "../src/lib/crisis";
import { cleanImport, sampleImport } from "../src/lib/manual";
import { buildRetired, cleanReason, isYmd, maskText } from "../src/lib/retire";
import { FILL_MAX, STAFF_SIDE, cleanAnswers, condFlags, condPatch, makeCode, monthOf, moodPatch, nextStreak, prevMonth, type Streak } from "../src/lib/team";
import examples from "../config/examples.json";

type Data = Record<string, unknown>;
const err = (code: string, message: string) => Object.assign(new Error(message), { code: "functions/" + code });
const me = () => { const u = getAuth().currentUser; if (!u) throw err("unauthenticated", "ログインしてください"); const c = store.get(`_claims/${u.uid}`) || {}; return { uid: u.uid, team: String(c.gteam || ""), role: String(c.grole || "") }; };
const jstDay = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);

interface Sample { json: (input: string, o?: Data) => Promise<unknown> }
let sp: Promise<Sample | null> | null = null;
export let aiMode: "claude" | "fake" | "unknown" = "unknown";
const tell = () => window.dispatchEvent(new Event("glb-ai-mode"));
function sample(): Promise<Sample | null> {
  const w = window as unknown as { claude?: { use?: (n: string) => Promise<unknown> } };
  if (!sp) sp = (w.claude?.use ? (w.claude.use("sample") as Promise<Sample | null>).catch(() => null) : Promise.resolve(null)).then((s) => { aiMode = s ? "claude" : "fake"; tell(); return s; });
  return sp;
}
void sample();
// AIが使えないときの見本の答え（例の言い方は、ミャンマー語の訳がある）
const SAMPLE_TEXT: Record<string, string> = { my: "（နမူနာ）", en: "(sample translation)", vi: "(bản dịch mẫu)", id: "(contoh terjemahan)", ne: "(नमुना अनुवाद)" };
const ex = (t: string) => examples.phrases.find((p) => p.ja === t || p.my === t) || examples.rules.find((r) => r.ja === t || r.my === t || r.why === t);
function fake(kind: AiKind, text: string, langs: string[]): Data {
  if (kind === "instr") return sampleInstr(text, langs, (c) => `${SAMPLE_TEXT[c] || "(sample)"} ${langName(c)}`) as unknown as Data;
  const e = ex(text.trim());
  if (kind === "x2ja") return { ja: e ? e.ja : `（見本：ここに日本語訳が出ます）${text}`, risk: "" };
  const tr: Data = {};
  for (const c of langs) tr[c] = { text: c === "my" && e ? ("why" in e && e.why === text.trim() ? e.whyMy : e.my) : `${SAMPLE_TEXT[c] || "(sample)"} ${langName(c)}`, back: e ? text : "（見本）" };
  if (kind === "easy") return { easy: text.replace(/適当に|なるべく|とりあえず/g, "").trim(), ruby: [], tr };
  return { tr };
}
async function translate(kind: AiKind, text: string, langs: string[], level = "N4"): Promise<Data> {
  const s = await sample();
  if (s) {
    try {
      const r = clean(kind, await s.json(`${prompt(kind, langs, level)}\n\n${userText(text)}`, { modelTier: "quick" }), langs) as unknown as Data;
      if (kind === "x2ja" ? r.ja : Object.keys(r.tr as Data).length === langs.length) return r;
    } catch (e) { if ((e as { code?: string }).code === "not_granted") { aiMode = "fake"; sp = Promise.resolve(null); tell(); } }
  }
  return clean(kind, fake(kind, text, langs), langs) as unknown as Data;
}
const log = (m: { uid: string; team: string }, kind: string, input: string, langs: string[], out: Data) => store.set(`teams/${m.team}/aiLogs/${store.newId()}`, { kind, input, output: JSON.stringify(out), langs, by: m.uid, at: Date.now() });

const handlers: Record<string, (d: Data) => Promise<unknown>> = {
  async glbAi(d) {
    const m = me(); if (!m.team) throw err("permission-denied", "チームに入っていません");
    const kind = String(d.kind) as AiKind, text = String(d.text || "").trim().slice(0, 1500), langs = cleanLangs(d.langs);
    if (!["ja2x", "x2ja", "easy", "instr"].includes(kind) || !text) throw err("invalid-argument", "文が空です");
    if (kind !== "x2ja" && !langs.length) throw err("invalid-argument", "訳す言葉がありません");
    if (m.role === "mm" && kind !== "x2ja") throw err("permission-denied", "使えません");
    const out = await translate(kind, text, langs, cleanLevel(d.level));
    if (kind === "instr") { const k = dangerKind(text); const f = out.flags as string[]; if (k && !f.includes(k)) f.push(k); if (f.length) out.quiz = []; }
    if (kind !== "x2ja") log(m, kind, text, langs, out);
    return out;
  },
  async glbLessonTr(d) {
    const m = me(); const lang = String(d.lang || ""), id = String(d.lesson || "");
    const l = (lessonsCfg.lessons as LessonSrc[]).find((x) => x.id === id);
    if (!m.team || !l || !LANGS.includes(lang)) throw err("invalid-argument", "教材か言葉の指定が正しくありません");
    const path = `teams/${m.team}/lessonTr/${id}_${lang}`, old = store.get(path);
    if (old && old.ver === l.ver) return old;
    const src = lessonPlain(l); let tr = null;
    const s = await sample();
    if (s) { try { tr = cleanLessonTr(await s.json(`${lessonPrompt(lang)}\n\n${JSON.stringify(src)}`, { modelTier: "quick" }), src, lang); } catch (e) { if ((e as { code?: string }).code === "not_granted") { aiMode = "fake"; sp = Promise.resolve(null); tell(); } } }
    if (!tr) tr = cleanLessonTr(sampleLessonTr(src, `${SAMPLE_TEXT[lang] || "(sample)"}`), src, lang);
    if (!tr) throw err("failed-precondition", "訳せませんでした");
    const doc = { ...tr, lesson: id, lang, ver: l.ver, at: Date.now() } as unknown as Data;
    store.set(path, doc); log(m, "lesson", `${id}（${l.ver}）`, [lang], tr as unknown as Data);
    return doc;
  },
  async glbFill(d) {
    const m = me(); const lang = cleanLangs([d.lang])[0]; if (!lang || !m.team) throw err("invalid-argument", "言葉の指定が正しくありません");
    let n = 0;
    for (const r of store.list(`teams/${m.team}/rules`)) {
      if (n >= FILL_MAX) break; const tr = (r.data.tr || {}) as Data; if (tr[lang]) continue;
      const a = (await translate("ja2x", String(r.data.ja), [lang])).tr as Data, b = r.data.why ? (await translate("ja2x", String(r.data.why), [lang])).tr as Data : {};
      const x = a[lang] as { text: string; back: string } | undefined; if (!x) continue;
      store.update(r.path, { tr: { ...tr, [lang]: { ...x, why: (b[lang] as { text?: string } | undefined)?.text || "" } } }); n++;
    }
    for (const p of store.list(`teams/${m.team}/phrases`)) {
      if (n >= FILL_MAX) break; const tr = (p.data.tr || {}) as Data; if (tr[lang] || p.data.srcLang === lang) continue;
      const x = ((await translate("ja2x", String(p.data.ja), [lang])).tr as Data)[lang]; if (!x) continue;
      store.update(p.path, { tr: { ...tr, [lang]: x } }); n++;
    }
    return { filled: n };
  },
  async glbConsult(d) {
    const m = me(); if (m.role !== "mm") throw err("permission-denied", "使えません");
    const text = String(d.text || "").trim().slice(0, 1500), lang = String(d.lang || ""); if (!text) throw err("invalid-argument", "文が空です");
    const r = lang === "ja" ? { ja: text, risk: "" } : await translate("x2ja", text, []);
    const risk = String(r.risk || "") || dangerKind(String(r.ja || "")) || "";
    const nick = d.anon ? "" : String(store.get(`teams/${m.team}/members/${m.uid}`)?.nick || "");
    const crisis = crisisKind(text, String(r.ja || "")) || "";
    store.set(`teams/${m.team}/consults/${store.newId()}`, { text, lang, ja: r.ja || "", risk, cat: cleanCat(d.cat), crisis, anon: !!d.anon, nick, by: d.anon ? "" : m.uid, at: Date.now(), status: "new" });
    return { ok: true, crisis };
  },
  async glbCheckin(d) {
    const m = me(); if (m.role !== "mm") throw err("permission-denied", "使えません");
    const day = jstDay(), path = `teams/${m.team}/streaks/${m.uid}`;
    const s = nextStreak((store.get(path) as unknown as Streak) || null, day, Number(d.level)); if (!s) throw err("failed-precondition", "今日は、もう答えました");
    store.set(path, s as unknown as Data); store.set(`teams/${m.team}/moods/${day}`, moodPatch((store.get(`teams/${m.team}/moods/${day}`) as Record<string, number>) || null, day, s));
    return { ok: true };
  },
  // 見本版：PDFの中は読まず、見本の候補を返す（本番はサーバーがAIで読む）
  async glbImport(d) {
    const m = me(); if (m.role !== "admin" || d.team !== m.team) throw err("permission-denied", "使えません");
    const name = String(d.name || "マニュアル.pdf").slice(0, 120), res = cleanImport(sampleImport(name)), id = store.newId();
    store.set(`teams/${m.team}/imports/${id}`, { name, ...res, by: m.uid, at: Date.now() } as unknown as Data);
    log(m, "manual", name, [], res as unknown as Data);
    return { id, name, ...res };
  },
  async glbRetire(d) {
    const m = me(); if (m.role !== "admin") throw err("permission-denied", "使えません");
    const uid = String(d.uid || ""), reason = cleanReason(d.reason), leftAt = String(d.leftAt || "");
    if (!uid || uid === m.uid || !reason || !isYmd(leftAt)) throw err("invalid-argument", "退職日と理由を入れてください");
    const base = `teams/${m.team}`, mem = store.get(`${base}/members/${uid}`) as Data | undefined;
    if (!mem || mem.role !== "mm") throw err("not-found", "外国人スタッフが見つかりません");
    const L = (c: string) => store.list(`${base}/${c}`), by = (c: string, f: string) => L(c).filter((x) => x.data[f] === uid);
    const names = L("members").map((x) => String(x.data.nick || ""));
    const [ojt, lr, ivs, cons, conds, reps, reads] = [by("ojt", "uid"), by("lessonResults", "uid"), by("interviews", "uid"), by("consults", "by"), by("conditions", "uid"), by("reports", "by"), by("instrReads", "uid")];
    const rec = buildRetired({ n: L("retired").length + 1, member: mem, leftAt, reason, names, ojt: ojt.map((x) => x.data), lessons: lr.map((x) => x.data), interviews: ivs.map((x) => x.data), consults: cons.map((x) => x.data), conds: conds.map((x) => x.data), reports: reps.map((x) => x.data), now: Date.now() });
    store.set(`${base}/retired/${store.newId()}`, rec as unknown as Data);
    for (const s of [ojt, lr, ivs, conds, reps, reads, by("selfs", "uid")]) for (const x of s) store.delete(x.path);
    for (const x of cons) store.set(x.path, { by: "", nick: "", anon: true, retired: true, text: maskText(String(x.data.text || ""), names), ja: maskText(String(x.data.ja || ""), names) }, true);
    for (const p of ["private", "visas", "streaks", "understood"]) store.delete(`${base}/${p}/${uid}`);
    store.delete(`${base}/members/${uid}`); store.set(`_claims/${uid}`, {});
    store.set(`${base}/accessLogs/${store.newId()}`, { what: "retire", target: rec.label, by: m.uid, at: Date.now() });
    return { label: rec.label };
  },
  async glbCondition(d) {
    const m = me(); if (m.role !== "mm") throw err("permission-denied", "使えません");
    const a = cleanAnswers(d.a); if (!a) throw err("invalid-argument", "4つ全部選んでください");
    const month = monthOf(Date.now()), base = `teams/${m.team}`, path = `${base}/conditions/${m.uid}_${month}`;
    if (store.get(path)) throw err("failed-precondition", "今月は、もう答えました");
    const prev = store.get(`${base}/conditions/${m.uid}_${prevMonth(month)}`), f = condFlags(a, prev ? cleanAnswers(prev.a) : null, d.talk === true);
    store.set(path, { uid: m.uid, month, a, ...f, at: Date.now() });
    store.set(`${base}/conditionStats/${month}`, condPatch((store.get(`${base}/conditionStats/${month}`) as Data) || null, month, a, f) as unknown as Data);
    return { ok: true };
  },
  async glbCondNamed(d) {
    const m = me(); if (m.role !== "admin") throw err("permission-denied", "担当者だけが見られます");
    const q = String(d.month || ""), month = /^\d{4}-\d{2}$/.test(q) ? q : monthOf(Date.now()), base = `teams/${m.team}`;
    const list: Data[] = [];
    for (const c of store.list(`${base}/conditions`)) {
      if (c.data.month !== month) continue;
      const uid = String(c.data.uid), ok = store.get(`${base}/private/${uid}`)?.condName === true, talk = c.data.talk === true, mem = store.get(`${base}/members/${uid}`);
      if (!mem || (!ok && !talk)) continue;
      list.push({ uid, nick: String(mem.nick || ""), talk, ...(ok ? { a: c.data.a, low: c.data.low === true, worse: c.data.worse === true } : {}) });
    }
    store.set(`${base}/accessLogs/${store.newId()}`, { what: "condition", target: month, by: m.uid, at: Date.now(), n: list.length });
    return { month, list };
  },
  async glbCodes(d) {
    const m = me(); if (m.role !== "admin") throw err("permission-denied", "担当者だけが見られます");
    const code = () => makeCode((n) => crypto.getRandomValues(new Uint8Array(n)));
    if (d.renew || !store.get(`_codes/${m.team}`)?.leader) store.set(`_codes/${m.team}`, { mm: code(), ja: code(), leader: code(), admin: code() });
    return store.get(`_codes/${m.team}`);
  },
  async glbJoin() { throw err("failed-precondition", "見本版では、上の帯で人を切りかえてください"); },
};
void STAFF_SIDE;
export const getFunctions = (..._a: unknown[]) => ({});
export const connectFunctionsEmulator = (..._a: unknown[]) => {};
export function httpsCallable<T, R>(_f: unknown, name: string, _o?: unknown) {
  return async (data: T): Promise<{ data: R }> => { const h = handlers[name]; if (!h) throw err("not-found", "見本版にはない機能です"); return { data: (await h((data || {}) as Data)) as R }; };
}
