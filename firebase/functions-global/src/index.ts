// 宿のはじめて帳 外国人スタッフ版のサーバー側（Cloud Functions、東京リージョン）
//   glbTeamCreate : 運営者が、チームを作る。担当者・日本人スタッフ・外国人スタッフのコードを返す
//   glbJoin       : コードでチームに入る（役割はカスタムクレーム gteam、grole）
//   glbCodes      : 担当者が、コードを見る、作り直す
//   glbAi         : 訳す（日本語→ミャンマー語は逆翻訳つき、ミャンマー語→日本語、やさしい日本語）
//   glbConsult    : 外国人スタッフの相談を訳して、担当者に届ける（名前を伏せることもできる）
//   glbCheckin    : 外国人スタッフの今日の気分。担当者には人数だけを見せる
import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2";
import { defineSecret, defineString } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";
import { PROMPTS, clean, hasMyanmar, parseJsonText, type AiKind } from "./shared/ai";
import { dangerKind } from "./shared/danger";
import { LIMITS, ROLES, makeCode, moodPatch, nextStreak, type Streak } from "./shared/team";
import aiCfg from "./config/ai.json";

initializeApp();
setGlobalOptions({ region: "asia-northeast1", maxInstances: 10 });
const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");
const GLOBAL_AI_MODEL = defineString("GLOBAL_AI_MODEL", { default: "" });
const db = () => getFirestore();
type Role = (typeof ROLES)[number];

function need(cond: unknown, code: "unauthenticated" | "permission-denied" | "invalid-argument" | "not-found" | "resource-exhausted" | "failed-precondition", msg: string): asserts cond {
  if (!cond) throw new HttpsError(code, msg);
}
const uidOf = (req: CallableRequest): string => { need(req.auth, "unauthenticated", "ログインしてください"); return req.auth.uid; };
const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const jstDay = (ms = Date.now()) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
// チームの人か（役割はクレーム。チームを抜けた人は members がない）
async function member(req: CallableRequest, roles: Role[]): Promise<{ uid: string; team: string; role: Role }> {
  const uid = uidOf(req), t = req.auth!.token, team = String(t.gteam || ""), role = String(t.grole || "") as Role;
  need(team && team === str((req.data || {}).team, 40) && roles.includes(role), "permission-denied", "このチームでは使えません");
  need((await db().doc(`teams/${team}/members/${uid}`).get()).exists, "permission-denied", "チームに入っていません");
  return { uid, team, role };
}
async function count(uid: string, field: "ai" | "consults", limit: number): Promise<void> {
  const ref = db().doc(`glbUsage/${uid}_${jstDay()}`);
  const ok = await db().runTransaction(async (tx) => {
    const s = await tx.get(ref), cur = (s.exists ? s.get(field) : 0) || 0;
    if (cur >= limit) return false;
    tx.set(ref, { uid, day: jstDay(), [field]: cur + 1 }, { merge: true }); return true;
  });
  need(ok, "resource-exhausted", "今日の回数の上限です。明日また使えます。");
}

// ---------- コード ----------
const newCode = () => makeCode((n) => randomBytes(n));
async function issueCodes(team: string): Promise<Record<Role, string>> {
  const old = await db().doc(`glbCodes/${team}`).get();
  const codes = { mm: newCode(), ja: newCode(), admin: newCode() } as Record<Role, string>;
  const b = db().batch();
  if (old.exists) for (const r of ROLES) if (old.get(r)) b.delete(db().doc(`glbInvites/${old.get(r)}`));
  for (const r of ROLES) b.set(db().doc(`glbInvites/${codes[r]}`), { team, role: r, at: Date.now() });
  b.set(db().doc(`glbCodes/${team}`), codes);
  await b.commit();
  return codes;
}
export const glbTeamCreate = onCall(async (req) => {
  uidOf(req); need(req.auth!.token.role === "operator", "permission-denied", "運営者だけが作れます");
  const name = str((req.data || {}).name, 40); need(name.length >= 2, "invalid-argument", "チームの名前を入れてください");
  const team = randomBytes(8).toString("hex");
  await db().doc(`teams/${team}`).set({ name, createdAt: Date.now() });
  return { team, codes: await issueCodes(team) };
});
export const glbJoin = onCall(async (req) => {
  const uid = uidOf(req), code = str((req.data || {}).code, 12).toUpperCase();
  need(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code), "not-found", "コードが合いません");
  const inv = await db().doc(`glbInvites/${code}`).get();
  need(inv.exists, "not-found", "コードが合いません");
  const team = String(inv.get("team")), role = String(inv.get("role")) as Role;
  const user = await getAuth().getUser(uid), claims = { ...(user.customClaims || {}) } as Record<string, unknown>;
  // 前のチームを抜ける（1人1チーム）
  if (claims.gteam && claims.gteam !== team) await db().doc(`teams/${claims.gteam}/members/${uid}`).delete();
  await getAuth().setCustomUserClaims(uid, { ...claims, gteam: team, grole: role });
  const ref = db().doc(`teams/${team}/members/${uid}`), cur = await ref.get();
  if (!cur.exists || cur.get("role") !== role) await ref.set({ role, nick: "", joinedAt: Date.now() });
  return { team, role };
});
export const glbCodes = onCall(async (req) => {
  const m = await member(req, ["admin"]);
  if ((req.data || {}).renew === true) return issueCodes(m.team);
  const s = await db().doc(`glbCodes/${m.team}`).get();
  return s.exists ? s.data() : issueCodes(m.team);
});

// ---------- 訳 ----------
async function callClaude(kind: AiKind, text: string, uid: string): Promise<unknown> {
  if (process.env.AI_FAKE === "1") return kind === "my2ja" ? { ja: `（テスト訳）${text}`, risk: "" } : kind === "easy" ? { easy: text, my: "စမ်းသပ်ဘာသာပြန်", back: text } : { my: "စမ်းသပ်ဘာသာပြန်", back: text };
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() });
  let res;
  try { res = await client.messages.create({ model: GLOBAL_AI_MODEL.value() || aiCfg.model, max_tokens: aiCfg.maxTokens, system: PROMPTS[kind], messages: [{ role: "user", content: `元の文：\n${text}` }] }); }
  catch (e) { throw new HttpsError("unavailable", "AIにつながりませんでした"); }
  await db().doc(`glbUsage/${uid}_${jstDay()}`).set({ tokIn: FieldValue.increment(res.usage.input_tokens || 0), tokOut: FieldValue.increment(res.usage.output_tokens || 0) }, { merge: true });
  const t = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
  try { return parseJsonText(t); } catch (e) { throw new HttpsError("internal", "AIの答えを読み取れませんでした"); }
}
async function translate(kind: AiKind, text: string, uid: string) {
  const r = clean(kind, await callClaude(kind, text, uid)) as unknown as Record<string, string>;
  need(kind === "my2ja" ? r.ja : hasMyanmar(r.my), "failed-precondition", "訳せませんでした");
  return r;
}
export const glbAi = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60 }, async (req) => {
  const kind = str((req.data || {}).kind, 10) as AiKind, text = str((req.data || {}).text, 1500);
  need(["ja2my", "my2ja", "easy"].includes(kind) && text, "invalid-argument", "文が空です");
  // 外国人スタッフが使うのは、ミャンマー語→日本語だけ
  const m = await member(req, kind === "my2ja" ? ["mm", "ja", "admin"] : ["ja", "admin"]);
  await count(m.uid, "ai", LIMITS.aiPerDay);
  return translate(kind, text, m.uid);
});

// ---------- 相談 ----------
export const glbConsult = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60 }, async (req) => {
  const m = await member(req, ["mm"]);
  const my = str((req.data || {}).text, 1500), anon = (req.data || {}).anon === true;
  need(my, "invalid-argument", "文が空です");
  await count(m.uid, "consults", LIMITS.consultsPerDay);
  // 訳せなくても、相談は届ける（担当者がミャンマー語のまま見られる）
  let ja = "", risk = "";
  try { const r = await translate("my2ja", my, m.uid); ja = r.ja; risk = r.risk; } catch (e) { /* 訳なしで届ける */ }
  risk = risk || dangerKind(ja) || "";
  const nick = anon ? "" : String((await db().doc(`teams/${m.team}/members/${m.uid}`).get()).get("nick") || "");
  await db().collection(`teams/${m.team}/consults`).add({ my, ja, risk, anon, nick, by: anon ? "" : m.uid, at: Date.now(), status: "new" });
  return { ok: true };
});

// ---------- 気分 ----------
export const glbCheckin = onCall(async (req) => {
  const m = await member(req, ["mm"]);
  const day = jstDay(), sRef = db().doc(`teams/${m.team}/streaks/${m.uid}`), mRef = db().doc(`teams/${m.team}/moods/${day}`);
  const ok = await db().runTransaction(async (tx) => {
    const [s, md] = await Promise.all([tx.get(sRef), tx.get(mRef)]);
    const next = nextStreak(s.exists ? (s.data() as Streak) : null, day, Number((req.data || {}).level));
    if (!next) return false;
    tx.set(sRef, next); tx.set(mRef, moodPatch(md.exists ? (md.data() as Record<string, number>) : null, day, next));
    return true;
  });
  need(ok, "failed-precondition", "今日は、もう答えました");
  return { ok: true };
});
