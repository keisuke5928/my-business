// 宿のはじめて帳 外国人スタッフ版のサーバー側（Cloud Functions、東京リージョン）
//   glbTeamCreate : 運営者が、チームを作る。担当者・日本人スタッフ・外国人スタッフのコードを返す
//   glbJoin       : コードでチームに入る（役割はカスタムクレーム gteam、grole）
//   glbCodes      : 担当者が、コードを見る、作り直す
//   glbAi         : 訳す（日本語→外国語は逆翻訳つき、外国語→日本語、やさしい日本語、指示とクイズ）。AIの記録を残す
//   glbLessonTr   : 教材を本人の言葉に訳して残す（言葉ごとに1回。教材を直したら作り直す）
//   glbFill       : 本人の言葉の訳がない決まりと言い方を、訳して足す
//   glbConsult    : 外国人スタッフの相談を訳して、担当者に届ける（名前を伏せることもできる）
//   glbCheckin    : 外国人スタッフの今日の気分（答えるかは自由）。担当者には人数だけを見せる
//   glbCondition  : 月1回のコンディション（4問）。本人の答えは本人だけ。担当者には人数だけ
//   glbCondNamed  : 担当者が、名前つきのコンディションを見る（本人が同意した人と、話したい人だけ）。見た記録を残す
//   glbImport     : 担当者が送った今のマニュアル（PDF）から、決まりと言い方の候補を作る。PDFは読んだらすぐ消す
import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { setGlobalOptions } from "firebase-functions/v2";
import { defineSecret, defineString } from "firebase-functions/params";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getStorage } from "firebase-admin/storage";
import { getFirestore, FieldValue, type QuerySnapshot } from "firebase-admin/firestore";
import { randomBytes } from "node:crypto";
import { prompt, userText, clean, cleanLangs, cleanLevel, parseJsonText, sampleInstr, lessonPlain, lessonPrompt, cleanLessonTr, sampleLessonTr, LANGS, type AiKind, type LessonSrc } from "./shared/ai";
import lessonsCfg from "./config/lessons.json";
import { dangerKind } from "./shared/danger";
import { cleanCat, crisisKind } from "./shared/crisis";
import { IMPORT, cleanImport, manualPrompt, sampleImport } from "./shared/manual";
import { buildRetired, cleanReason, isYmd, maskText } from "./shared/retire";
import { FILL_MAX, LIMITS, ROLES, STAFF_SIDE, cleanAnswers, condFlags, condPatch, makeCode, monthOf, moodPatch, nextStreak, prevMonth, type Streak } from "./shared/team";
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
async function count(uid: string, field: "ai" | "consults" | "imports", limit: number): Promise<void> {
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
  const codes = Object.fromEntries(ROLES.map((r) => [r, newCode()])) as Record<Role, string>;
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
  // お試し：最初の30日（26章）。続けると決めたら、運営者が teams/{t} に paid: true を入れる
  const now = Date.now();
  await db().doc(`teams/${team}`).set({ name, createdAt: now, trialUntil: now + 30 * 86400000 });
  return { team, codes: await issueCodes(team) };
});
export const glbJoin = onCall(async (req) => {
  const uid = uidOf(req), code = str((req.data || {}).code, 12).toUpperCase();
  need(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code), "not-found", "コードが合いません");
  const inv = await db().doc(`glbInvites/${code}`).get();
  need(inv.exists, "not-found", "コードが合いません");
  const team = String(inv.get("team")), role = String(inv.get("role")) as Role;
  const user = await getAuth().getUser(uid), claims = { ...(user.customClaims || {}) } as Record<string, unknown>;
  // お試し中（trialUntil があり paid でない）は、外国人スタッフは3人まで（26章、apps/global/src/lib/trial.ts と同じ）
  if (role === "mm") {
    const t = (await db().doc(`teams/${team}`).get()).data() || {};
    if (typeof t.trialUntil === "number" && t.trialUntil > 0 && !t.paid) {
      const mm = await db().collection(`teams/${team}/members`).where("role", "==", "mm").get();
      need(mm.docs.some((x) => x.id === uid) || mm.size < 3, "failed-precondition", "trial-full");
    }
  }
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
  // 前の形（現場リーダーのコードがない）なら作り直す
  return s.exists && s.get("leader") ? s.data() : issueCodes(m.team);
});

// ---------- 訳 ----------
// AI_FAKE=1（エミュレーター）のときの答え。言葉ごとに、その文字のテスト訳を返す
const FAKE: Record<string, string> = { my: "စမ်းသပ်ဘာသာပြန်", en: "test translation", vi: "bản dịch thử", id: "terjemahan uji", ne: "परीक्षण अनुवाद" };
function fakeAnswer(kind: AiKind, text: string, langs: string[]): unknown {
  if (kind === "instr") return sampleInstr(text, langs, (c) => FAKE[c] || "test");
  if (kind === "x2ja") return { ja: `（テスト訳）${text}`, risk: "" };
  const tr = Object.fromEntries(langs.map((c) => [c, { text: FAKE[c] || "test", back: text }]));
  return kind === "easy" ? { easy: text, ruby: [], tr } : { tr };
}
async function callClaude(kind: AiKind, text: string, langs: string[], uid: string, level = "N4"): Promise<unknown> {
  if (process.env.AI_FAKE === "1") return fakeAnswer(kind, text, langs);
  return askClaude(prompt(kind, langs, level), userText(text), kind === "instr" ? aiCfg.maxTokensInstr : aiCfg.maxTokens, uid);
}
type UserContent = string | ({ type: "text"; text: string } | { type: "document"; source: { type: "base64"; media_type: "application/pdf"; data: string } })[];
async function askClaude(system: string, user: UserContent, maxTokens: number, uid: string): Promise<unknown> {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY.value() });
  let res;
  try { res = await client.messages.create({ model: GLOBAL_AI_MODEL.value() || aiCfg.model, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }); }
  catch (e) { throw new HttpsError("unavailable", "AIにつながりませんでした"); }
  await db().doc(`glbUsage/${uid}_${jstDay()}`).set({ tokIn: FieldValue.increment(res.usage.input_tokens || 0), tokOut: FieldValue.increment(res.usage.output_tokens || 0) }, { merge: true });
  const t = res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("").trim();
  try { return parseJsonText(t); } catch (e) { throw new HttpsError("internal", "AIの答えを読み取れませんでした"); }
}
async function translate(kind: AiKind, text: string, langs: string[], uid: string, level = "N4"): Promise<Record<string, unknown>> {
  const r = clean(kind, await callClaude(kind, text, langs, uid, level), langs) as unknown as Record<string, unknown>;
  need(kind === "x2ja" ? r.ja : Object.keys(r.tr as object).length > 0, "failed-precondition", "訳せませんでした");
  return r;
}
export const glbAi = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60 }, async (req) => {
  const kind = str((req.data || {}).kind, 10) as AiKind, text = str((req.data || {}).text, 1500), langs = cleanLangs((req.data || {}).langs);
  need(["ja2x", "x2ja", "easy", "instr"].includes(kind) && text, "invalid-argument", "文が空です");
  need(kind === "x2ja" || langs.length, "invalid-argument", "訳す言葉がありません");
  // 外国人スタッフが使うのは、自分の言葉→日本語だけ
  const m = await member(req, kind === "x2ja" ? [...ROLES] : (STAFF_SIDE as Role[]));
  await count(m.uid, "ai", LIMITS.aiPerDay);
  const out = await translate(kind, text, langs, m.uid, cleanLevel((req.data || {}).level));
  // 指示：AIが見落としても、言葉の一覧で危ない話題を見つけたら印をつけ、クイズは作らない
  if (kind === "instr") { const d = dangerKind(text); const f = out.flags as string[]; if (d && !f.includes(d)) f.push(d); if (f.length) out.quiz = []; }
  // AIが作った訳とやさしい日本語は、記録を残す（担当者が見られる）。外国人スタッフの文は相談などを含むので残さない
  if (kind !== "x2ja") await db().collection(`teams/${m.team}/aiLogs`).add({ kind, input: text, output: JSON.stringify(out), langs, by: m.uid, at: Date.now() });
  return out;
});
// 教材の訳。チームの中に残し、同じ言葉の人は使い回す。教材の ver が上がったら作り直す
export const glbLessonTr = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 120 }, async (req) => {
  const m = await member(req, [...ROLES]);
  const lang = str((req.data || {}).lang, 5), id = str((req.data || {}).lesson, 10);
  const l = (lessonsCfg.lessons as LessonSrc[]).find((x) => x.id === id);
  need(l && LANGS.includes(lang), "invalid-argument", "教材か言葉の指定が正しくありません");
  const path = `teams/${m.team}/lessonTr/${id}_${lang}`, old = await db().doc(path).get();
  if (old.exists && old.get("ver") === l.ver) return old.data();
  await count(m.uid, "ai", LIMITS.aiPerDay);
  const src = lessonPlain(l);
  const raw = process.env.AI_FAKE === "1" ? sampleLessonTr(src, FAKE[lang] || "test") : await askClaude(lessonPrompt(lang), JSON.stringify(src), aiCfg.maxTokensInstr, m.uid);
  const tr = cleanLessonTr(raw, src, lang);
  need(tr, "failed-precondition", "訳せませんでした");
  const doc = { ...tr, lesson: id, lang, ver: l.ver, at: Date.now() };
  await db().doc(path).set(doc);
  await db().collection(`teams/${m.team}/aiLogs`).add({ kind: "lesson", input: `${id}（${l.ver}）`, output: JSON.stringify(tr), langs: [lang], by: m.uid, at: Date.now() });
  return doc;
});
// ---------- 今のマニュアル（PDF）から、決まりと言い方の候補を作る ----------
// 担当者が Cloud Storage の glbImports/{チーム}/{本人}/ に置いたPDFを読み、すぐ消す。候補は imports/ に置き、担当者が選んで保存する
export const glbImport = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 300, memory: "1GiB" }, async (req) => {
  const m = await member(req, ["admin"]);
  const path = str((req.data || {}).path, 300), name = str((req.data || {}).name, 120) || "マニュアル.pdf";
  need(path.startsWith(`glbImports/${m.team}/${m.uid}/`) && /^[\w/-]+\.pdf$/.test(path), "invalid-argument", "ファイルの指定が正しくありません");
  const file = getStorage().bucket().file(path);
  let buf: Buffer;
  try {
    const [meta] = await file.getMetadata();
    need(Number(meta.size || 0) <= IMPORT.maxMB * 1024 * 1024 && meta.contentType === "application/pdf", "invalid-argument", `PDFで、${IMPORT.maxMB}MBまでです`);
    await count(m.uid, "imports", IMPORT.perDay);
    [buf] = await file.download();
  } finally { await file.delete().catch(() => undefined); }
  const raw = process.env.AI_FAKE === "1" ? sampleImport(name)
    : await askClaude(manualPrompt(), [{ type: "document", source: { type: "base64", media_type: "application/pdf", data: buf.toString("base64") } }, { type: "text", text: `ファイルの名前：${name}` }], IMPORT.maxTokens, m.uid)
      .catch((e) => { throw e instanceof HttpsError && e.code === "unavailable" ? new HttpsError("unavailable", "読みとれませんでした。ページが多いときは、50ページくらいずつに分けてください") : e; });
  const res = cleanImport(raw);
  need(res.items.length || res.notes.length, "failed-precondition", "決まりにできる内容が見つかりませんでした");
  const ref = await db().collection(`teams/${m.team}/imports`).add({ name, ...res, by: m.uid, at: Date.now() });
  await db().collection(`teams/${m.team}/aiLogs`).add({ kind: "manual", input: name, output: JSON.stringify(res), langs: [], by: m.uid, at: Date.now() });
  return { id: ref.id, name, ...res };
});

// 本人の言葉の訳がない決まりと言い方を、訳して足す（新しい言葉の人が入ったとき）
export const glbFill = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 300 }, async (req) => {
  const m = await member(req, [...ROLES]);
  const lang = cleanLangs([(req.data || {}).lang])[0];
  need(lang, "invalid-argument", "言葉の指定が正しくありません");
  let n = 0;
  const one = async (ja: string) => { await count(m.uid, "ai", LIMITS.aiPerDay * 2); return (await translate("ja2x", ja, [lang], m.uid)).tr as Record<string, { text: string; back: string }>; };
  for (const d of (await db().collection(`teams/${m.team}/rules`).limit(200).get()).docs) {
    if (n >= FILL_MAX) break; const tr = (d.get("tr") || {}) as Record<string, unknown>; if (tr[lang]) continue;
    try {
      const a = await one(String(d.get("ja") || "")), why = String(d.get("why") || ""), b = why ? await one(why) : {};
      if (!a[lang]) continue;
      await d.ref.update({ [`tr.${lang}`]: { ...a[lang], why: b[lang]?.text || "" } }); n++;
    } catch (e) { break; }
  }
  for (const d of (await db().collection(`teams/${m.team}/phrases`).limit(300).get()).docs) {
    if (n >= FILL_MAX) break; const tr = (d.get("tr") || {}) as Record<string, unknown>; if (tr[lang] || d.get("srcLang") === lang) continue;
    try { const a = await one(String(d.get("ja") || "")); if (!a[lang]) continue; await d.ref.update({ [`tr.${lang}`]: a[lang] }); n++; } catch (e) { break; }
  }
  return { filled: n };
});

// ---------- 相談 ----------
export const glbConsult = onCall({ secrets: [ANTHROPIC_API_KEY], timeoutSeconds: 60 }, async (req) => {
  const m = await member(req, ["mm"]);
  const text = str((req.data || {}).text, 1500), anon = (req.data || {}).anon === true, lang = str((req.data || {}).lang, 5);
  need(text, "invalid-argument", "文が空です");
  await count(m.uid, "consults", LIMITS.consultsPerDay);
  // 訳せなくても、相談は届ける（担当者が元の文のまま見られる）
  let ja = lang === "ja" ? text : "", risk = "";
  if (!ja) try { const r = await translate("x2ja", text, [], m.uid); ja = String(r.ja); risk = String(r.risk || ""); } catch (e) { /* 訳なしで届ける */ }
  risk = risk || dangerKind(ja) || "";
  // 種類（本人が選ぶ）と、危ない言葉（本人の言葉と訳の両方で見る）。窓口の案内は本人の画面に出すだけで、中身は外に送らない
  const cat = cleanCat((req.data || {}).cat), crisis = crisisKind(text, ja) || "";
  const nick = anon ? "" : String((await db().doc(`teams/${m.team}/members/${m.uid}`).get()).get("nick") || "");
  await db().collection(`teams/${m.team}/consults`).add({ text, lang, ja, risk, cat, crisis, anon, nick, by: anon ? "" : m.uid, at: Date.now(), status: "new" });
  return { ok: true, crisis };
});

// ---------- 退職（CLAUDE.md 外国人スタッフ版の9）。名前を外して残し、在留期限や同意は消す。もとに戻せない ----------
export const glbRetire = onCall({ timeoutSeconds: 120 }, async (req) => {
  const m = await member(req, ["admin"]);
  const d = req.data || {}, uid = str(d.uid, 128), reason = cleanReason(d.reason), leftAt = str(d.leftAt, 10);
  need(uid && uid !== m.uid && reason && isYmd(leftAt), "invalid-argument", "退職日と理由を入れてください");
  const base = `teams/${m.team}`, mRef = db().doc(`${base}/members/${uid}`), ms = await mRef.get();
  need(ms.exists && ms.get("role") === "mm", "not-found", "外国人スタッフが見つかりません");
  const q = (c: string, f: string) => db().collection(`${base}/${c}`).where(f, "==", uid).get();
  const rows = (s: QuerySnapshot) => s.docs.map((x) => x.data() as Record<string, unknown>);
  const [mems, ojt, lr, ivs, cons, conds, reps, reads, done] = await Promise.all([db().collection(`${base}/members`).get(), q("ojt", "uid"), q("lessonResults", "uid"), q("interviews", "uid"), q("consults", "by"), q("conditions", "uid"), q("reports", "by"), q("instrReads", "uid"), db().collection(`${base}/retired`).get()]);
  const names = mems.docs.map((x) => String(x.get("nick") || ""));
  const rec = buildRetired({ n: done.size + 1, member: ms.data() as Record<string, unknown>, leftAt, reason, names, ojt: rows(ojt), lessons: rows(lr), interviews: rows(ivs), consults: rows(cons), conds: rows(conds), reports: rows(reps), now: Date.now() });
  const selfs = await q("selfs", "uid"); // 本人の見立ては残さない（本人ひとりの答え）
  const w = db().bulkWriter();
  void w.create(db().collection(`${base}/retired`).doc(), rec as unknown as Record<string, unknown>);
  for (const s of [ojt, lr, ivs, conds, reps, reads, selfs]) for (const x of s.docs) void w.delete(x.ref);
  // 相談は残す。名前とのつながりを外し、名前と数字を消す
  for (const x of cons.docs) void w.update(x.ref, { by: "", nick: "", anon: true, retired: true, text: maskText(String(x.get("text") || ""), names), ja: maskText(String(x.get("ja") || ""), names) });
  for (const p of ["private", "visas", "streaks", "understood"]) void w.delete(db().doc(`${base}/${p}/${uid}`));
  void w.delete(mRef);
  void w.create(db().collection(`${base}/accessLogs`).doc(), { what: "retire", target: rec.label, by: m.uid, at: Date.now() });
  await w.close();
  // チームに入れなくする（ほかのアプリの印は残す）
  try { const u = await getAuth().getUser(uid), c = { ...(u.customClaims || {}) } as Record<string, unknown>; delete c.gteam; delete c.grole; await getAuth().setCustomUserClaims(uid, c); await getAuth().revokeRefreshTokens(uid); } catch (e) { /* 匿名の人が消えていても進める */ }
  return { label: rec.label };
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

// ---------- 月1回のコンディション（P0-3） ----------
// 本人の答え（conditions）は本人だけが読める。担当者は月ごとの人数（conditionStats）だけ。
export const glbCondition = onCall(async (req) => {
  const m = await member(req, ["mm"]);
  const a = cleanAnswers((req.data || {}).a), talk = (req.data || {}).talk === true;
  need(a, "invalid-argument", "4つ全部選んでください");
  const month = monthOf(Date.now()), base = `teams/${m.team}`;
  const cRef = db().doc(`${base}/conditions/${m.uid}_${month}`), pRef = db().doc(`${base}/conditions/${m.uid}_${prevMonth(month)}`), sRef = db().doc(`${base}/conditionStats/${month}`);
  const ok = await db().runTransaction(async (tx) => {
    const [c, p, s] = await Promise.all([tx.get(cRef), tx.get(pRef), tx.get(sRef)]);
    if (c.exists) return false;
    const f = condFlags(a, p.exists ? cleanAnswers(p.get("a")) : null, talk);
    tx.set(cRef, { uid: m.uid, month, a, ...f, at: Date.now() });
    tx.set(sRef, condPatch(s.exists ? s.data()! : null, month, a, f));
    return true;
  });
  need(ok, "failed-precondition", "今月は、もう答えました");
  return { ok: true };
});
// 名前つきで見られるのは、本人が「名前つきで見せていい」を選んでいる人（答えも見える）と、「話したい」を選んだ人（答えは見えない）だけ。
// 同意はその場で確かめるので、本人が取り消すと、すぐに見えなくなる。開いたら見た記録を残す。
export const glbCondNamed = onCall(async (req) => {
  const m = await member(req, ["admin"]);
  const q = str((req.data || {}).month, 7), month = /^\d{4}-\d{2}$/.test(q) ? q : monthOf(Date.now()), base = `teams/${m.team}`;
  const list: Record<string, unknown>[] = [];
  for (const d of (await db().collection(`${base}/conditions`).where("month", "==", month).get()).docs) {
    const uid = String(d.get("uid")), p = await db().doc(`${base}/private/${uid}`).get(), mem = await db().doc(`${base}/members/${uid}`).get();
    const ok = p.exists && p.get("condName") === true, talk = d.get("talk") === true;
    if (!mem.exists || (!ok && !talk)) continue;
    list.push({ uid, nick: String(mem.get("nick") || ""), talk, ...(ok ? { a: d.get("a"), low: d.get("low") === true, worse: d.get("worse") === true } : {}) });
  }
  await db().collection(`${base}/accessLogs`).add({ what: "condition", target: month, by: m.uid, at: Date.now(), n: list.length });
  return { month, list };
});
