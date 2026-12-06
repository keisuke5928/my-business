// 外国人スタッフ版の読み書きの決まり（firestore.rules の teams の所）を、エミュレーターで確かめる。
// 使い方: エミュレーターを動かしてから node tests/global-rules.js
const P = "demo-yado", H = "http://127.0.0.1";
const FS = `${H}:8080/v1/projects/${P}/databases/(default)/documents`;
const results = [];
const ok = (name, cond, extra) => results.push([cond ? "OK" : "NG", name, extra || ""]);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(uid, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ iss: `https://securetoken.google.com/${P}`, aud: P, auth_time: now, user_id: uid, sub: uid, iat: now, exp: now + 3600, firebase: { sign_in_provider: "anonymous", identities: {} }, ...claims })}.`;
}
const T = {
  mm: token("mm1", { gteam: "t1", grole: "mm" }), mm2: token("mm2", { gteam: "t1", grole: "mm" }), ja: token("ja1", { gteam: "t1", grole: "ja" }), lead: token("ld1", { gteam: "t1", grole: "leader" }), admin: token("ad1", { gteam: "t1", grole: "admin" }),
  other: token("x1", { gteam: "t2", grole: "admin" }), left: token("gone", { gteam: "t1", grole: "admin" }), op: token("op", { role: "operator" }), owner: "owner",
};
const val = (v) => typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : v && typeof v === "object" ? { mapValue: { fields: fields(v) } } : { stringValue: String(v) };
function fields(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])); }
async function req(method, path, who, body, mask) {
  const q = mask ? "?" + mask.map((m) => `updateMask.fieldPaths=${m}`).join("&") : "";
  const r = await fetch(`${FS}/${path}${q}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${T[who]}` }, body: body ? JSON.stringify({ fields: fields(body) }) : undefined });
  return r.status;
}
const get = (p, w) => req("GET", p, w), put = (p, w, b) => req("PATCH", p, w, b), patch = (p, w, b) => req("PATCH", p, w, b, Object.keys(b)), del = (p, w) => req("DELETE", p, w);
async function list(parent, coll, who) {
  const r = await fetch(`${FS}/${parent}:runQuery`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${T[who]}` }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], limit: 5 } }) });
  return r.status;
}
const A = (s) => s === 200, D = (s) => s === 403;

(async () => {
  await fetch(`${H}:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: "DELETE" });
  const now = Date.now(), t = "teams/t1";
  // 準備（サーバーが書くもの）
  await put(t, "owner", { name: "見本", createdAt: now });
  for (const [u, r] of [["mm1", "mm"], ["mm2", "mm"], ["ja1", "ja"], ["ld1", "leader"], ["ad1", "admin"]]) await put(`${t}/members/${u}`, "owner", { role: r, nick: "", joinedAt: now });
  await put("teams/t2/members/x1", "owner", { role: "admin", nick: "", joinedAt: now });
  await put(`${t}/consults/c1`, "owner", { text: "x", lang: "my", ja: "y", risk: "", anon: true, nick: "", by: "", at: now, status: "new" });
  await put(`${t}/moods/2026-12-06`, "owner", { day: "2026-12-06", n1: 1, n2: 0, n3: 0, alert: 0 });
  await put(`${t}/streaks/mm1`, "owner", { last: "2026-12-06", level: 1, lowRun: 1 });
  await put(`${t}/aiLogs/l1`, "owner", { kind: "ja2x", input: "a", output: "b", by: "ja1", at: now });
  await put("glbInvites/ABCD-EFGH", "owner", { team: "t1", role: "admin", at: now });
  const rule = { ja: "5分前に集まる", why: "", tr: { my: { text: "မ", back: "", why: "" }, vi: { text: "a", back: "", why: "" } }, checked: {}, by: "ja1", at: now };

  // 決まり
  ok("日本人スタッフは決まりを足せる", A(await put(`${t}/rules/r1`, "ja", rule)));
  ok("外国人スタッフは決まりを足せない", D(await put(`${t}/rules/r2`, "mm", { ...rule, by: "mm1" })));
  ok("決まりを足すときに「確認済み」にはできない", D(await put(`${t}/rules/r3`, "ja", { ...rule, checked: { my: true } })));
  ok("決まりに、決まっていない項目は足せない", D(await put(`${t}/rules/r4`, "ja", { ...rule, name: "山田" })));
  ok("日本人スタッフは「確認済み」にできない", D(await patch(`${t}/rules/r1`, "ja", { checked: { my: true } })));
  ok("担当者は言葉ごとに「確認済み」にできる", A(await patch(`${t}/rules/r1`, "admin", { checked: { my: true } })));
  ok("担当者は訳の中身は変えられない", D(await patch(`${t}/rules/r1`, "admin", { tr: {}, checked: {} })));
  ok("現場リーダーは決まりを足せる", A(await put(`${t}/rules/r5`, "lead", { ...rule, by: "ld1" })));
  ok("現場リーダーは「確認済み」にできない", D(await patch(`${t}/rules/r5`, "lead", { checked: { my: true } })));
  ok("日本人スタッフが直すと、確認済みは外れる（残したまま直せない）", D(await patch(`${t}/rules/r1`, "ja", { ja: "直す", by: "ja1", checked: { my: true } })) && A(await patch(`${t}/rules/r1`, "ja", { ja: "直す", by: "ja1", checked: {} })));
  ok("チームの人は決まりを読める", A(await get(`${t}/rules/r1`, "mm")));
  ok("ほかのチームの人は読めない", D(await get(`${t}/rules/r1`, "other")) && D(await list(t, "rules", "other")));
  ok("チームを抜けた人は読めない", D(await get(`${t}/rules/r1`, "left")));
  ok("運営者もチームの中身は読まない", D(await get(`${t}/rules/r1`, "op")));
  ok("日本人スタッフは決まりを消せない", D(await del(`${t}/rules/r1`, "ja")));
  // わかった
  ok("外国人スタッフは自分の「わかった」を書ける", A(await put(`${t}/understood/mm1`, "mm", { r1: now })));
  ok("ほかの人の「わかった」は書けない", D(await put(`${t}/understood/mm2`, "mm", { r1: now })));
  // 質問
  ok("外国人スタッフは質問できる", A(await put(`${t}/questions/q1`, "mm", { ruleId: "r1", text: "ထပ်ပြောပေးပါ", lang: "my", ja: "もう一度", by: "mm1", at: now })));
  ok("ほかの人の名前で質問できない", D(await put(`${t}/questions/q2`, "mm", { ruleId: "r1", text: "x", lang: "my", ja: "", by: "mm2", at: now })));
  ok("外国人スタッフは答えを書けない", D(await patch(`${t}/questions/q1`, "mm", { answerJa: "x" })));
  ok("日本人スタッフは答えを書ける", A(await patch(`${t}/questions/q1`, "ja", { answerJa: "はい", answerTr: { my: { text: "ဟုတ်", back: "はい" } }, answeredAt: now })));
  ok("答える人は質問の文を変えられない", D(await patch(`${t}/questions/q1`, "ja", { text: "変える" })));
  // 言い方
  ok("外国人スタッフは「言いたいこと」を足せる", A(await put(`${t}/phrases/p1`, "mm", { from: "mm", src: "b", srcLang: "my", ja: "a", tr: { my: { text: "b", back: "" } }, checked: {}, by: "mm1", at: now })));
  ok("外国人スタッフは日本人の言い方としては足せない", D(await put(`${t}/phrases/p2`, "mm", { from: "ja", ja: "a", tr: {}, checked: {}, by: "mm1", at: now })));
  ok("言い方の「確認済み」は担当者だけ", D(await patch(`${t}/phrases/p1`, "ja", { checked: { my: true } })) && A(await patch(`${t}/phrases/p1`, "admin", { checked: { my: true } })));
  // 相談
  ok("外国人スタッフは相談を直接は書けない（サーバーが訳して書く）", D(await put(`${t}/consults/c2`, "mm", { text: "x", lang: "my", ja: "", risk: "", anon: true, nick: "", by: "", at: now, status: "new" })));
  ok("相談は担当者だけが読める", A(await get(`${t}/consults/c1`, "admin")) && D(await get(`${t}/consults/c1`, "ja")) && D(await get(`${t}/consults/c1`, "lead")) && D(await get(`${t}/consults/c1`, "mm")) && D(await list(t, "consults", "ja")));
  ok("担当者が変えられるのは「対応済み」だけ", A(await patch(`${t}/consults/c1`, "admin", { status: "done" })) && D(await patch(`${t}/consults/c1`, "admin", { ja: "書きかえ" })));
  // 気分
  ok("日ごとの気分の人数は担当者だけが読める", A(await get(`${t}/moods/2026-12-06`, "admin")) && D(await get(`${t}/moods/2026-12-06`, "ja")) && D(await get(`${t}/moods/2026-12-06`, "mm")));
  ok("気分の続き具合は本人だけが読める（担当者も読めない）", A(await get(`${t}/streaks/mm1`, "mm")) && D(await get(`${t}/streaks/mm1`, "mm2")) && D(await get(`${t}/streaks/mm1`, "admin")));
  ok("気分はサーバーだけが書ける", D(await put(`${t}/moods/2026-12-07`, "admin", { n1: 0 })) && D(await put(`${t}/streaks/mm1`, "mm", { last: "x", level: 3, lowRun: 0 })));
  // すれちがい、わかりにくい
  ok("すれちがいは日本人スタッフが残せる", A(await put(`${t}/troubles/x1`, "ja", { ruleId: "r1", what: "時間が伝わっていなかった", by: "ja1", at: now })));
  ok("すれちがいは外国人スタッフからは見えない", D(await get(`${t}/troubles/x1`, "mm")) && D(await list(t, "troubles", "mm")));
  ok("「わかりにくい」はだれでも送れる", A(await put(`${t}/flags/f1`, "mm", { kind: "rule", target: "r1", lang: "my", by: "mm1", at: now })));
  ok("「わかりにくい」を読むのは日本人スタッフと担当者", D(await get(`${t}/flags/f1`, "mm")) && A(await get(`${t}/flags/f1`, "ja")) && A(await get(`${t}/flags/f1`, "lead")));
  // 名前、コード
  ok("自分の呼び名と同意は書ける", A(await patch(`${t}/members/mm1`, "mm", { nick: "ミン", consentAt: now })));
  ok("自分の言葉とふりがなの設定は書ける", A(await patch(`${t}/members/mm1`, "mm", { nick: "ミン", lang: "vi", ruby: false })));
  ok("言葉の設定に長すぎる値は入れられない", D(await patch(`${t}/members/mm1`, "mm", { nick: "ミン", lang: "toolonglang" })));
  ok("自分の役割は変えられない", D(await patch(`${t}/members/mm1`, "mm", { role: "admin" })));
  ok("ほかの人の呼び名は変えられない", D(await patch(`${t}/members/mm2`, "mm", { nick: "x" })));
  ok("気分は現場リーダーも読めない", D(await get(`${t}/moods/2026-12-06`, "lead")));
  ok("AIの記録は担当者だけが読める。だれも書けない", A(await get(`${t}/aiLogs/l1`, "admin")) && D(await get(`${t}/aiLogs/l1`, "lead")) && D(await get(`${t}/aiLogs/l1`, "ja")) && D(await put(`${t}/aiLogs/l2`, "admin", { kind: "x" })));
  ok("コードはだれも読めない（サーバーだけ）", D(await get("glbInvites/ABCD-EFGH", "admin")) && D(await get("glbCodes/t1", "admin")));

  for (const [s, n, x] of results) console.log(`${s}  ${n}${x ? "  (" + x + ")" : ""}`);
  const ng = results.filter((r) => r[0] !== "OK").length;
  console.log(`\n${results.length}項目、NG ${ng}`); process.exit(ng ? 1 : 0);
})();
