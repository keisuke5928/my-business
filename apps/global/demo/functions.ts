// 見本版：firebase/functions の代わり。本番のサーバー（firebase/functions-global）と同じ決まりで、この端末の中で動かす。
// AIは、Claudeのアプリの「sample」で本物のClaudeを使う。使えないときは、例の言い方の訳を使い、なければ見本の印をつけて返す。
import { store } from "../../note/demo/store";
import { getAuth } from "./auth";
import { prompt, clean, hasMyanmar, type AiKind } from "../src/lib/ai";
import { dangerKind } from "../src/lib/danger";
import { nextStreak, moodPatch, makeCode, type Streak } from "../src/lib/team";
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
const ex = (t: string) => examples.phrases.find((p) => p.ja === t || p.my === t) || examples.rules.find((r) => r.ja === t || r.my === t || r.why === t);
function fake(kind: AiKind, text: string): Data {
  const e = ex(text.trim());
  if (kind === "my2ja") return { ja: e ? e.ja : `（見本：ここに日本語訳が出ます）${text}`, risk: "" };
  const my = e ? (("why" in e && e.why === text.trim()) ? e.whyMy : e.my) : `（見本：ここにミャンマー語訳が出ます）`;
  if (kind === "easy") return { easy: text.replace(/適当に|なるべく|とりあえず/g, "").trim(), my, back: e ? text : "（見本）" };
  return { my, back: e ? text : "（見本）" };
}
async function translate(kind: AiKind, text: string): Promise<Data> {
  const s = await sample();
  if (s) {
    try { const r = clean(kind, await s.json(prompt(kind, text), { modelTier: "quick" })) as unknown as Data; if (kind === "my2ja" ? r.ja : hasMyanmar(String(r.my))) return r; }
    catch (e) { if ((e as { code?: string }).code === "not_granted") { aiMode = "fake"; sp = Promise.resolve(null); tell(); } }
  }
  return clean(kind, fake(kind, text)) as unknown as Data;
}

const handlers: Record<string, (d: Data) => Promise<unknown>> = {
  async glbAi(d) {
    const m = me(); if (!m.team) throw err("permission-denied", "チームに入っていません");
    const kind = String(d.kind) as AiKind, text = String(d.text || "").trim().slice(0, 1500);
    if (!["ja2my", "my2ja", "easy"].includes(kind) || !text) throw err("invalid-argument", "文が空です");
    if (m.role === "mm" && kind !== "my2ja") throw err("permission-denied", "使えません");
    return translate(kind, text);
  },
  async glbConsult(d) {
    const m = me(); if (m.role !== "mm") throw err("permission-denied", "使えません");
    const my = String(d.text || "").trim().slice(0, 1500); if (!my) throw err("invalid-argument", "文が空です");
    const r = await translate("my2ja", my), risk = String(r.risk || "") || dangerKind(String(r.ja || "")) || "";
    const nick = d.anon ? "" : String(store.get(`teams/${m.team}/members/${m.uid}`)?.nick || "");
    store.set(`teams/${m.team}/consults/${store.newId()}`, { my, ja: r.ja || "", risk, anon: !!d.anon, nick, by: d.anon ? "" : m.uid, at: Date.now(), status: "new" });
    return { ok: true };
  },
  async glbCheckin(d) {
    const m = me(); if (m.role !== "mm") throw err("permission-denied", "使えません");
    const day = jstDay(), path = `teams/${m.team}/streaks/${m.uid}`;
    const s = nextStreak((store.get(path) as unknown as Streak) || null, day, Number(d.level)); if (!s) throw err("failed-precondition", "今日は、もう答えました");
    store.set(path, s as unknown as Data); store.set(`teams/${m.team}/moods/${day}`, moodPatch((store.get(`teams/${m.team}/moods/${day}`) as Record<string, number>) || null, day, s));
    return { ok: true };
  },
  async glbCodes(d) {
    const m = me(); if (m.role !== "admin") throw err("permission-denied", "担当者だけが見られます");
    if (d.renew) store.set(`_codes/${m.team}`, { mm: makeCode((n) => crypto.getRandomValues(new Uint8Array(n))), ja: makeCode((n) => crypto.getRandomValues(new Uint8Array(n))), admin: makeCode((n) => crypto.getRandomValues(new Uint8Array(n))) });
    return store.get(`_codes/${m.team}`);
  },
  async glbJoin() { throw err("failed-precondition", "見本版では、上の帯で人を切りかえてください"); },
};
export const getFunctions = (..._a: unknown[]) => ({});
export const connectFunctionsEmulator = (..._a: unknown[]) => {};
export function httpsCallable<T, R>(_f: unknown, name: string, _o?: unknown) {
  return async (data: T): Promise<{ data: R }> => { const h = handlers[name]; if (!h) throw err("not-found", "見本版にはない機能です"); return { data: (await h((data || {}) as Data)) as R }; };
}
