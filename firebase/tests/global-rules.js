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
  other: token("x1", { gteam: "t2", grole: "admin" }), nw: token("new1"), nw2: token("new2"), noclaim: token("ad1"), left: token("gone", { gteam: "t1", grole: "admin" }), op: token("op", { role: "operator" }), opf: token("opf"), opx: token("opx"), owner: "owner",
};
const val = (v) => Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : v && typeof v === "object" ? { mapValue: { fields: fields(v) } } : { stringValue: String(v) };
function fields(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)])); }
async function req(method, path, who, body, mask) {
  const q = mask ? "?" + mask.map((m) => `updateMask.fieldPaths=${m}`).join("&") : "";
  const r = await fetch(`${FS}/${path}${q}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${T[who]}` }, body: body ? JSON.stringify({ fields: fields(body) }) : undefined });
  return r.status;
}
const get = (p, w) => req("GET", p, w), put = (p, w, b) => req("PATCH", p, w, b), patch = (p, w, b) => req("PATCH", p, w, b, Object.keys(b)), del = (p, w) => req("DELETE", p, w);
async function list(parent, coll, who, eq) {
  const where = eq ? { fieldFilter: { field: { fieldPath: eq[0] }, op: eq[2] || "EQUAL", value: val(eq[1]) } } : undefined;
  const r = await fetch(`${FS}${parent ? "/" + parent : ""}:runQuery`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${T[who]}` }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: coll }], where, limit: 5 } }) });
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
  ok("現場リーダーが直すと、確認済みは外れる（残したまま直せない）", D(await patch(`${t}/rules/r1`, "lead", { ja: "直す", by: "ld1", checked: { my: true } })) && A(await patch(`${t}/rules/r1`, "lead", { ja: "直す", by: "ld1", checked: {}, chAt: now })));
  ok("日本人スタッフは決まりを直せない（直しを出す。23章2）", D(await patch(`${t}/rules/r1`, "ja", { ja: "直す2", by: "ja1", checked: {} })));
  await put(`${t}/rules/ra`, "admin", { ...rule, ja: "卵のアレルギーの印を見る", by: "ad1" });
  ok("アレルギーの決まりは担当者だけが直せる", D(await patch(`${t}/rules/ra`, "lead", { ja: "印を見る", by: "ld1", checked: {} })) && D(await patch(`${t}/rules/r5`, "lead", { ja: "そばの印を見る", by: "ld1", checked: {} }))
    && A(await patch(`${t}/rules/ra`, "admin", { ja: "卵のアレルギーの印を必ず見る", by: "ad1", checked: {} })));
  ok("前の形の記録：リーダーと担当者が書き、日本の側が読む。外国人スタッフは読めない", A(await put(`${t}/ruleHist/h1`, "lead", { rule: "r1", ja: "前の文", why: "", by: "ld1", at: now }))
    && D(await put(`${t}/ruleHist/h2`, "ja", { rule: "r1", ja: "前の文", why: "", by: "ja1", at: now })) && A(await get(`${t}/ruleHist/h1`, "ja")) && D(await get(`${t}/ruleHist/h1`, "mm")));
  // みんなで育てるマニュアル（23章2）
  const fx = { target: "lesson:l07", step: 1, kind: "unclear", text: "敷布団の向きが分からない", by: "mm1", at: now, status: "new" };
  ok("直し：外国人スタッフも出せる。ほかの人の名前では出せない。見送り済みでは出せない", A(await put(`${t}/fixes/f1`, "mm", fx)) && D(await put(`${t}/fixes/f2`, "mm", { ...fx, by: "mm2" })) && D(await put(`${t}/fixes/f3`, "mm", { ...fx, status: "in" })));
  ok("直し：形のおかしいものは出せない", D(await put(`${t}/fixes/f4`, "mm", { ...fx, kind: "bad" })) && D(await put(`${t}/fixes/f5`, "mm", { ...fx, target: "room:101" })) && D(await put(`${t}/fixes/f6`, "mm", { ...fx, text: "" })) && D(await put(`${t}/fixes/f7`, "mm", { ...fx, photo: "x" })));
  ok("直し：読めるのは本人とリーダー・担当者。ほかの外国人スタッフと日本人スタッフは読めない", A(await get(`${t}/fixes/f1`, "mm")) && A(await get(`${t}/fixes/f1`, "lead")) && A(await get(`${t}/fixes/f1`, "admin")) && D(await get(`${t}/fixes/f1`, "mm2")) && D(await get(`${t}/fixes/f1`, "ja")));
  ok("直し：入れる・見送るはリーダーと担当者だけ。中身は変えられない", D(await patch(`${t}/fixes/f1`, "mm", { status: "in", doneBy: "mm1", doneAt: now })) && D(await patch(`${t}/fixes/f1`, "lead", { text: "変える" }))
    && A(await patch(`${t}/fixes/f1`, "lead", { status: "in", doneBy: "ld1", doneAt: now })));
  const wy = { lesson: "l07", step: 1, text: "この宿では、枕は窓のほうに置く。", by: "ld1", at: now, fix: "f1", from: "mm1" };
  ok("宿のやり方：リーダーと担当者が入れる。外国人スタッフと日本人スタッフは入れられない。チームの人が読める", A(await put(`${t}/ways/w1`, "lead", wy)) && D(await put(`${t}/ways/w2`, "mm", { ...wy, by: "mm1" })) && D(await put(`${t}/ways/w3`, "ja", { ...wy, by: "ja1" })) && A(await get(`${t}/ways/w1`, "mm")));
  ok("宿のやり方：配膳（l05）とアレルギーの話題は担当者だけ", D(await put(`${t}/ways/w4`, "lead", { ...wy, lesson: "l05" })) && D(await put(`${t}/ways/w5`, "lead", { ...wy, text: "えびの印の膳は先輩が運ぶ" })) && A(await put(`${t}/ways/w6`, "admin", { ...wy, lesson: "l05", by: "ad1" })));
  ok("宿のやり方：消さずに元に戻す（off）。文は変えられない。消せない", A(await patch(`${t}/ways/w1`, "lead", { off: true, offBy: "ld1", offAt: now })) && D(await patch(`${t}/ways/w1`, "lead", { text: "変える" })) && D(await del(`${t}/ways/w1`, "admin"))
    && D(await patch(`${t}/ways/w6`, "lead", { off: true, offBy: "ld1", offAt: now })));
  const vd = { lesson: "l07", step: 1, yt: "dQw4w9WgXcQ", by: "ld1", at: now };
  ok("手本の動画：リーダーと担当者が貼る。外国人スタッフは貼れない。チームの人が読める", A(await put(`${t}/videos/l07_1`, "lead", vd)) && D(await put(`${t}/videos/l07_2`, "mm", { ...vd, step: 2, by: "mm1" })) && A(await get(`${t}/videos/l07_1`, "mm")));
  ok("手本の動画：IDは11文字だけ。URLやほかの項目は入らない。id は教材_手順", D(await put(`${t}/videos/l07_3`, "lead", { ...vd, step: 3, yt: "https://evil.example/x" })) && D(await put(`${t}/videos/l07_4`, "lead", { ...vd, step: 4, url: "x" })) && D(await put(`${t}/videos/l07_9`, "lead", { ...vd, step: 5 })));
  ok("手本の動画：配膳（l05）は担当者だけ。外すのはリーダーと担当者", D(await put(`${t}/videos/l05_0`, "lead", { ...vd, lesson: "l05", step: 0 })) && A(await put(`${t}/videos/l05_0`, "admin", { ...vd, lesson: "l05", step: 0, by: "ad1" })) && D(await del(`${t}/videos/l07_1`, "mm")) && A(await del(`${t}/videos/l07_1`, "lead")));

  // プルダウンに宿が足す場所と仕事（23章1の7の21）
  const item = { kind: "task", ja: "浴衣を たたむ", places: ["リネン室"], tr: {}, checked: {}, by: "ld1", at: now };
  ok("場所と仕事：現場リーダーと担当者が足せる。日本人スタッフと外国人スタッフは足せない。チームの人が読める",
    A(await put(`${t}/briefItems/i1`, "lead", item)) && A(await put(`${t}/briefItems/i2`, "admin", { ...item, kind: "place", ja: "2階の休憩室", places: [], by: "ad1" }))
    && D(await put(`${t}/briefItems/i3`, "ja", { ...item, by: "ja1" })) && D(await put(`${t}/briefItems/i4`, "mm", { ...item, by: "mm1" })) && A(await get(`${t}/briefItems/i1`, "mm")) && D(await get(`${t}/briefItems/i1`, "other")));
  ok("場所と仕事：直す・消す（off）は担当者だけ", D(await patch(`${t}/briefItems/i1`, "lead", { ja: "浴衣を まとめる", by: "ld1", at: now })) && D(await patch(`${t}/briefItems/i1`, "lead", { off: true, by: "ld1", at: now }))
    && D(await del(`${t}/briefItems/i1`, "lead")) && A(await patch(`${t}/briefItems/i1`, "admin", { ja: "浴衣を まとめる", places: [], by: "ad1", at: now })) && A(await patch(`${t}/briefItems/i2`, "admin", { off: true, by: "ad1", at: now })));
  ok("場所と仕事：アレルギーの言葉の項目は担当者だけ", D(await put(`${t}/briefItems/i5`, "lead", { ...item, ja: "卵を くばる" })) && A(await put(`${t}/briefItems/i5`, "admin", { ...item, ja: "卵を くばる", by: "ad1" })));
  ok("場所と仕事：31文字以上、決まっていない項目、場所に出す場所、足すときの「確認済み」は入らない", D(await put(`${t}/briefItems/i6`, "lead", { ...item, ja: "あ".repeat(31) }))
    && D(await put(`${t}/briefItems/i6`, "lead", { ...item, name: "山田" })) && D(await put(`${t}/briefItems/i6`, "lead", { ...item, kind: "place", places: ["客室"] }))
    && D(await put(`${t}/briefItems/i6`, "lead", { ...item, checked: { my: true } })) && D(await put(`${t}/briefItems/i6`, "lead", { ...item, kind: "room" })));
  await put(`${t}/settings/brief`, "admin", { places: ["裏口"], always: [], by: "ad1", at: now });
  ok("前の形の「宿の場所」：現場リーダーは減らせない。担当者は減らせる", D(await put(`${t}/settings/brief`, "lead", { places: [], always: [], by: "ld1", at: now }))
    && A(await put(`${t}/settings/brief`, "lead", { places: ["裏口"], always: [], by: "ld1", at: now })) && A(await put(`${t}/settings/brief`, "admin", { places: [], always: [], by: "ad1", at: now })));

  // 運営者（無料の形）と、施設ごとの名前なしのまとめ（24章、25章）
  await put("glbOps/opf", "owner", { at: now });
  const st = { name: "見本", mm: 2, ja: 1, leader: 1, admin: 1, trialUntil: 0, paid: false, lessonPct: 20, okN: 1, okTotal: 2, unsure: 1, lastAt: now, at: now };
  ok("運営者の印は、アプリからは書けない（本人も、担当者も）", D(await put("glbOps/opx", "opx", { at: now })) && D(await put("glbOps/ad1", "admin", { at: now })) && A(await get("glbOps/opf", "opf")) && D(await get("glbOps/opf", "admin")));
  ok("まとめ：担当者が数だけを書ける。名前とお試しはチームの文書と同じ値だけ", A(await put("glbStats/t1", "admin", st))
    && D(await put("glbStats/t1", "admin", { ...st, name: "別の名前" })) && D(await put("glbStats/t1", "admin", { ...st, paid: true }))
    && D(await put("glbStats/t1", "admin", { ...st, staff: ["mm1"] })) && D(await put("glbStats/t1", "admin", { ...st, nick: "山田" })) && D(await put("glbStats/t1", "admin", { ...st, lessonPct: 101 }))
    && D(await put("glbStats/t1", "admin", { ...st, at: now - 86400000 })));
  ok("まとめ：モニターの印はチームの文書と同じ値だけ（印のないチームで true は書けない）", A(await put("glbStats/t1", "admin", { ...st, monitor: false })) && D(await put("glbStats/t1", "admin", { ...st, monitor: true })));
  ok("まとめ：担当者でない人は数を書けない。最後に使った時刻だけは、チームのだれでも直せる", D(await put("glbStats/t1", "lead", { ...st, mm: 7 })) && D(await patch("glbStats/t1", "mm", { mm: 9 }))
    && A(await patch("glbStats/t1", "mm", { lastAt: now })) && D(await patch("glbStats/t1", "other", { lastAt: now })) && D(await patch("glbStats/t1", "mm", { lastAt: now + 86400000 })));
  ok("まとめ：読めるのは運営者だけ（チームの人と、登録していない人は読めない）", A(await get("glbStats/t1", "opf")) && A(await list("", "glbStats", "opf")) && A(await get("glbStats/t1", "op"))
    && D(await get("glbStats/t1", "admin")) && D(await get("glbStats/t1", "opx")) && D(await list("", "glbStats", "opx")));
  ok("運営者（無料の形）は、チームの中身と名前を読めない", D(await get(t, "opf")) && D(await get(`${t}/members/mm1`, "opf")) && D(await list(t, "members", "opf"))
    && D(await list(t, "instructions", "opf")) && D(await list(t, "instrReads", "opf")) && D(await list(t, "lessonResults", "opf")) && D(await get(`${t}/consults/c1`, "opf"))
    && D(await get("glbCodes/t1", "opf")) && D(await get("glbUsers/mm1", "opf")) && D(await list(t, "briefItems", "opf")));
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
  // 指示とクイズ（P0-1）
  const quiz = [{ q: "何枚？", choices: ["1", "2", "3"], answer: 1, tr: { my: { q: "ဘယ်နှစ်ခု", choices: ["1", "2", "3"] } } }];
  const ins = { ja: "タオルを2枚", easy: "タオルを 2枚{まい}", level: "N4", tr: { my: { text: "မ", back: "" } }, quiz, danger: "", to: "all", by: "ja1", at: now };
  ok("日本人スタッフは指示を送れる（全員あて）", A(await put(`${t}/instructions/i1`, "ja", ins)));
  ok("現場リーダーは1人あてに送れる", A(await put(`${t}/instructions/i2`, "lead", { ...ins, to: "mm1", by: "ld1" })));
  ok("外国人スタッフは指示を送れない", D(await put(`${t}/instructions/i3`, "mm", { ...ins, by: "mm1" })));
  ok("危ない話題の指示に、クイズはつけられない", D(await put(`${t}/instructions/i4`, "ja", { ...ins, danger: "allergy" })) && A(await put(`${t}/instructions/i5`, "ja", { ...ins, danger: "allergy", quiz: [] })));
  ok("決まっていないレベルや項目は入れられない", D(await put(`${t}/instructions/i6`, "ja", { ...ins, level: "N1" })) && D(await put(`${t}/instructions/i7`, "ja", { ...ins, name: "山田" })));
  ok("全員あての指示は外国人スタッフが読める", A(await get(`${t}/instructions/i1`, "mm2")) && A(await list(t, "instructions", "mm2", ["to", "all"])));
  ok("1人あての指示は、ほかの外国人スタッフは読めない", A(await get(`${t}/instructions/i2`, "mm")) && D(await get(`${t}/instructions/i2`, "mm2")) && A(await list(t, "instructions", "mm", ["to", "mm1"])) && D(await list(t, "instructions", "mm2", ["to", "mm1"])));
  ok("何人か選んだ指示（list）を送れる。2〜50人、toList なし・list 以外での toList はだめ", A(await put(`${t}/instructions/m1`, "ja", { ...ins, to: "list", toList: ["mm1", "mm2"] }))
    && D(await put(`${t}/instructions/m2`, "ja", { ...ins, to: "list" })) && D(await put(`${t}/instructions/m3`, "ja", { ...ins, to: "list", toList: ["mm1"] }))
    && D(await put(`${t}/instructions/m4`, "ja", { ...ins, to: "all", toList: ["mm1", "mm2"] })) && D(await put(`${t}/instructions/m5`, "ja", { ...ins, to: "list", toList: "mm1" })));
  await put(`${t}/instructions/m6`, "ja", { ...ins, to: "list", toList: ["mm1", "ja1"] });
  ok("何人か選んだ指示は、選ばれた外国人スタッフだけ読めて、本人の記録を残せる", A(await get(`${t}/instructions/m1`, "mm2")) && D(await get(`${t}/instructions/m6`, "mm2"))
    && A(await list(t, "instructions", "mm2", ["toList", "mm2", "ARRAY_CONTAINS"])) && D(await list(t, "instructions", "mm2", ["toList", "mm1", "ARRAY_CONTAINS"]))
    && A(await put(`${t}/instrReads/m1_mm2`, "mm2", { instr: "m1", uid: "mm2", sender: "ja1", seenAt: now })) && D(await put(`${t}/instrReads/m6_mm2`, "mm2", { instr: "m6", uid: "mm2", sender: "ja1", seenAt: now })));
  ok("外国人スタッフは指示を全部まとめては読めない", D(await list(t, "instructions", "mm")));
  ok("日本人スタッフは、ほかの人が送った指示を読めない", D(await get(`${t}/instructions/i2`, "ja")) && A(await get(`${t}/instructions/i1`, "ja")) && A(await list(t, "instructions", "ja", ["by", "ja1"])));
  ok("担当者は全部の指示を読める", A(await list(t, "instructions", "admin")));
  ok("指示は直せない（取り消して送り直す）", D(await patch(`${t}/instructions/i1`, "ja", { ja: "変える" })));
  ok("本人は「読んだ」「わかった」とクイズの答えを残せる", A(await put(`${t}/instrReads/i1_mm1`, "mm", { instr: "i1", uid: "mm1", sender: "ja1", seenAt: now })) && A(await patch(`${t}/instrReads/i1_mm1`, "mm", { okAt: now, picks: [1], correct: 1, total: 1 })));
  ok("ほかの人の名前では残せない", D(await put(`${t}/instrReads/i1_mm2`, "mm", { instr: "i1", uid: "mm2", sender: "ja1", seenAt: now })) && D(await put(`${t}/instrReads/i1_mm2`, "mm", { instr: "i1", uid: "mm1", sender: "ja1", seenAt: now })));
  ok("自分あてでない指示には残せない", D(await put(`${t}/instrReads/i2_mm2`, "mm2", { instr: "i2", uid: "mm2", sender: "ld1", seenAt: now })));
  ok("送った人をいつわれない", D(await put(`${t}/instrReads/i1_mm2`, "mm2", { instr: "i1", uid: "mm2", sender: "ld1", seenAt: now })));
  await put(`${t}/instrReads/i2_mm1`, "mm", { instr: "i2", uid: "mm1", sender: "ld1", seenAt: now });
  ok("クイズの結果：日本人スタッフは読めない", D(await get(`${t}/instrReads/i1_mm1`, "ja")) && D(await list(t, "instrReads", "ja", ["sender", "ja1"])));
  ok("クイズの結果：現場リーダーは、だれが送った指示の分も読める（「分からない」をリーダーにも知らせる。23章1）", A(await get(`${t}/instrReads/i2_mm1`, "lead")) && A(await get(`${t}/instrReads/i1_mm1`, "lead")) && A(await list(t, "instrReads", "lead")));
  ok("現場リーダーは全部の指示を読める。日本人スタッフは全部は読めない", A(await list(t, "instructions", "lead")) && A(await get(`${t}/instructions/i1`, "lead")) && D(await list(t, "instructions", "ja")));
  ok("クイズの結果：担当者は読める。ほかの外国人スタッフは読めない", A(await get(`${t}/instrReads/i1_mm1`, "admin")) && D(await get(`${t}/instrReads/i1_mm1`, "mm2")));
  // 今日の指示書（23章1）
  const br = { ...ins, tr: {}, quiz: [], brief: { task: "bath", place: "大浴場", time: "09:00", day: "2026-12-12" }, extra: "先にお風呂から" };
  ok("指示書：ひな形と書き足しで送れる", A(await put(`${t}/instructions/b1`, "ja", br)));
  ok("指示書：時間や日の形がおかしいと送れない", D(await put(`${t}/instructions/b2`, "ja", { ...br, brief: { ...br.brief, time: "9:00" } })) && D(await put(`${t}/instructions/b3`, "ja", { ...br, brief: { ...br.brief, day: "12/12" } })));
  ok("指示書：クイズはつけられない、知らない項目は入れられない", D(await put(`${t}/instructions/b4`, "ja", { ...br, quiz })) && D(await put(`${t}/instructions/b5`, "ja", { ...br, brief: { ...br.brief, room: "101" } })));
  ok("指示書：書き足しは300字まで", D(await put(`${t}/instructions/b6`, "ja", { ...br, extra: "あ".repeat(301) })));
  ok("指示書：本人は「分からない」と、答えた問い、仕事・場所・時間を残せる", A(await put(`${t}/instrReads/b1_mm1`, "mm", { instr: "b1", uid: "mm1", sender: "ja1", unsureAt: now }))
    && A(await patch(`${t}/instrReads/b1_mm1`, "mm", { okAt: now, asked: ["time", "place", "task"], firstOk: true, correct: 3, total: 3, task: "bath", place: "大浴場", time: "09:00" })));
  ok("指示書：了解のあとに「やっぱり分からない」を残せる", A(await patch(`${t}/instrReads/b1_mm1`, "mm", { unsureAt: now + 1000 })));
  ok("指示書：1回目で迷った所（3つまで）を残せる。4つ以上はだめ", A(await patch(`${t}/instrReads/b1_mm1`, "mm", { firstOk: false, missed: ["place"] })) && D(await patch(`${t}/instrReads/b1_mm1`, "mm", { missed: ["a", "b", "c", "d"] })));
  ok("指示書：答えた問いは3つまで、印の形は決まり", D(await patch(`${t}/instrReads/b1_mm1`, "mm", { asked: ["a", "b", "c", "d"] })) && D(await patch(`${t}/instrReads/b1_mm1`, "mm", { firstOk: "yes" })));
  ok("指示書の設定：担当者と現場リーダーが書ける。日本人スタッフと外国人スタッフは書けない", A(await put(`${t}/settings/brief`, "admin", { places: ["2階の休憩室"], always: [], by: "ad1", at: now }))
    && A(await put(`${t}/settings/brief`, "lead", { places: ["2階の休憩室"], always: ["mm1"], by: "ld1", at: now }))
    && D(await put(`${t}/settings/brief`, "ja", { places: [], always: [], by: "ja1", at: now })) && D(await put(`${t}/settings/brief`, "mm", { places: [], always: [], by: "mm1", at: now }))
    && A(await get(`${t}/settings/brief`, "mm")));
  ok("ほかのチームの人は指示を読めない", D(await get(`${t}/instructions/i1`, "other")));
  // 教材（P0-2）
  ok("本人はクイズの結果を残せる", A(await put(`${t}/lessonResults/l01_mm1`, "mm", { uid: "mm1", lesson: "l01", correct: 2, total: 2, at: now })));
  ok("ほかの人の結果は残せない、数がおかしいものも残せない", D(await put(`${t}/lessonResults/l01_mm2`, "mm", { uid: "mm2", lesson: "l01", correct: 2, total: 2, at: now })) && D(await put(`${t}/lessonResults/l01_mm1`, "mm", { uid: "mm1", lesson: "l01", correct: 3, total: 2, at: now })));
  ok("本人は2回の確かめ（日本語だけ、本人の言葉）の答えと種類を残せる", A(await put(`${t}/lessonResults/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", correct: 2, total: 2, at: now, ja: [-1, 0], own: [1, 0], lang: "my", cat: "lang" })));
  ok("確かめの種類は決まったものだけ、答えの数も5つまで", D(await put(`${t}/lessonResults/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", correct: 2, total: 2, at: now, cat: "bad" })) && D(await put(`${t}/lessonResults/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", correct: 2, total: 2, at: now, ja: [0, 0, 0, 0, 0, 0] })) && D(await put(`${t}/lessonResults/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", correct: 2, total: 2, at: now, note: "x" })));
  ok("クイズの結果：本人、現場リーダー、担当者は読める", A(await get(`${t}/lessonResults/l01_mm1`, "mm")) && A(await get(`${t}/lessonResults/l01_mm1`, "lead")) && A(await get(`${t}/lessonResults/l01_mm1`, "admin")) && A(await list(t, "lessonResults", "mm", ["uid", "mm1"])));
  ok("クイズの結果：日本人スタッフとほかの外国人スタッフは読めない", D(await get(`${t}/lessonResults/l01_mm1`, "ja")) && D(await get(`${t}/lessonResults/l01_mm1`, "mm2")) && D(await list(t, "lessonResults", "mm2")));
  ok("現場リーダーはOJTを記録できる", A(await put(`${t}/ojt/l01_mm1`, "lead", { uid: "mm1", lesson: "l01", level: 2, by: "ld1", at: now })));
  ok("OJTは、外国人スタッフ本人や日本人スタッフは記録できない", D(await put(`${t}/ojt/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", level: 3, by: "mm1", at: now })) && D(await put(`${t}/ojt/l02_mm1`, "ja", { uid: "mm1", lesson: "l02", level: 3, by: "ja1", at: now })));
  ok("OJTは外国人スタッフの分だけ、決まった段階だけ", D(await put(`${t}/ojt/l01_ja1`, "lead", { uid: "ja1", lesson: "l01", level: 1, by: "ld1", at: now })) && D(await put(`${t}/ojt/l03_mm1`, "lead", { uid: "mm1", lesson: "l03", level: 5, by: "ld1", at: now })));
  ok("OJT：本人は読める。ほかの外国人スタッフと日本人スタッフは読めない", A(await get(`${t}/ojt/l01_mm1`, "mm")) && D(await get(`${t}/ojt/l01_mm1`, "mm2")) && D(await get(`${t}/ojt/l01_mm1`, "ja")));
  // 本人の見立て（23章8の1）
  ok("本人の見立て：本人は自分の分をつけられる", A(await put(`${t}/selfs/l01_mm1`, "mm", { uid: "mm1", lesson: "l01", level: 3, at: now })));
  ok("本人の見立て：ほかの人の分、決まった印のほか、ほかの項目はだめ", D(await put(`${t}/selfs/l01_mm2`, "mm", { uid: "mm2", lesson: "l01", level: 3, at: now })) && D(await put(`${t}/selfs/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", level: 4, at: now })) && D(await put(`${t}/selfs/l02_mm1`, "mm", { uid: "mm1", lesson: "l02", level: 2, at: now, note: "x" })) && D(await put(`${t}/selfs/l02_ld1`, "lead", { uid: "ld1", lesson: "l02", level: 2, at: now })));
  ok("本人の見立て：読めるのは本人と担当者。現場リーダー、日本人スタッフ、ほかの外国人スタッフは読めない", A(await get(`${t}/selfs/l01_mm1`, "mm")) && A(await get(`${t}/selfs/l01_mm1`, "admin")) && D(await get(`${t}/selfs/l01_mm1`, "lead")) && D(await get(`${t}/selfs/l01_mm1`, "ja")) && D(await get(`${t}/selfs/l01_mm1`, "mm2")));
  await put(`${t}/lessonTr/l01_my`, "owner", { lesson: "l01", lang: "my", ver: 1, title: "မ" });
  ok("教材の訳はチームの人が読める。だれも書けない（サーバーだけ）", A(await get(`${t}/lessonTr/l01_my`, "mm")) && D(await put(`${t}/lessonTr/l02_my`, "admin", { title: "x" })) && D(await get(`${t}/lessonTr/l01_my`, "other")));
  // コンディション、同意、面談、見た記録（P0-3）
  await put(`${t}/conditions/mm1_2026-12`, "owner", { uid: "mm1", month: "2026-12", a: [3, 1, 2, 3], talk: false, low: true, worse: false, at: now });
  await put(`${t}/conditionStats/2026-12`, "owner", { month: "2026-12", answered: 1, low: 1, worse: 0, talk: 0, follow: 1, q1: [0, 0, 1] });
  ok("コンディションの答えは本人だけが読める", A(await get(`${t}/conditions/mm1_2026-12`, "mm")) && A(await list(t, "conditions", "mm", ["uid", "mm1"])));
  ok("コンディションの答えは、担当者も現場リーダーもほかの人も直接は読めない", D(await get(`${t}/conditions/mm1_2026-12`, "admin")) && D(await get(`${t}/conditions/mm1_2026-12`, "lead")) && D(await get(`${t}/conditions/mm1_2026-12`, "mm2")) && D(await list(t, "conditions", "admin")));
  ok("コンディションはだれも書けない（サーバーだけ）", D(await put(`${t}/conditions/mm1_2027-01`, "mm", { uid: "mm1", month: "2027-01", a: [3, 3, 3, 3], talk: false, at: now })));
  ok("月ごとの人数は担当者だけが読める", A(await get(`${t}/conditionStats/2026-12`, "admin")) && D(await get(`${t}/conditionStats/2026-12`, "lead")) && D(await get(`${t}/conditionStats/2026-12`, "ja")) && D(await get(`${t}/conditionStats/2026-12`, "mm")) && D(await put(`${t}/conditionStats/2026-12`, "admin", { answered: 9 })));
  ok("名前つきで見せる同意は、本人が付けたり外したりできる", A(await put(`${t}/private/mm1`, "mm", { condName: true, at: now })) && A(await put(`${t}/private/mm1`, "mm", { condName: false, at: now })) && A(await get(`${t}/private/mm1`, "mm")));
  ok("同意は本人の分だけ。担当者がかわりに付けることはできない。ほかの人は読めない", D(await put(`${t}/private/mm2`, "mm", { condName: true, at: now })) && D(await put(`${t}/private/mm1`, "admin", { condName: true, at: now })) && D(await get(`${t}/private/mm1`, "admin")) && D(await get(`${t}/private/mm1`, "lead")));
  // 退職者（名前を外した記録）
  ok("退職者の記録は担当者が読める", (await get(`${t}/retired/r1`, "admin")) !== 403);
  ok("退職者の記録：現場リーダー、外国人スタッフは読めない。担当者も書けない", D(await get(`${t}/retired/r1`, "lead")) && D(await get(`${t}/retired/r1`, "mm")) && D(await put(`${t}/retired/r1`, "admin", { label: "x", at: now })));
  // キャリア（P1-8）
  ok("キャリアの説明は担当者が書く。チームの人が読める", A(await put(`${t}/settings/career`, "admin", { text: "1. 宿の中で：教える役", url: "", tr: {}, by: "ad1", at: now })) && A(await get(`${t}/settings/career`, "mm")) && D(await put(`${t}/settings/career`, "lead", { text: "x", url: "", tr: {}, by: "ld1", at: now })));
  ok("キャリアの説明に、転職や求人の話は保存できない", D(await put(`${t}/settings/career`, "admin", { text: "1. 次は\n転職もできます", url: "", tr: {}, by: "ad1", at: now })) && D(await put(`${t}/settings/career`, "admin", { text: "求人の紹介", url: "", tr: {}, by: "ad1", at: now })));
  // 地域生活ガイド（P1-7）
  const pl = { kind: "hospital", name: "見本クリニック", tel: "0000-00-0000", hours: "9:00〜17:00", note: "", url: "https://example.com/map", by: "ad1", at: now };
  ok("地域ガイドは担当者がのせる。チームの人は読める", A(await put(`${t}/places/p1`, "admin", pl)) && A(await get(`${t}/places/p1`, "mm")) && A(await get(`${t}/places/p1`, "lead")));
  ok("地域ガイド：担当者以外はのせられない。決まった種類と https だけ", D(await put(`${t}/places/p2`, "lead", { ...pl, by: "ld1" })) && D(await put(`${t}/places/p2`, "mm", { ...pl, by: "mm1" })) && D(await put(`${t}/places/p2`, "admin", { ...pl, kind: "job" })) && D(await put(`${t}/places/p2`, "admin", { ...pl, url: "javascript:alert(1)" })) && D(await put(`${t}/places/p2`, "admin", { ...pl, name: "" })));
  ok("地域ガイド：担当者は消せる。ほかの人は消せない", D(await del(`${t}/places/p1`, "mm")) && A(await del(`${t}/places/p1`, "admin")));
  // 在留期限（P1-9）
  ok("在留期限は本人の private に日だけ入れられる（番号の欄はない）", A(await put(`${t}/private/mm1`, "mm", { condName: false, visaExp: "2027-03-01", visaShare: true, at: now })) && D(await put(`${t}/private/mm1`, "mm", { visaExp: "AB1234567CD", at: now })) && D(await put(`${t}/private/mm1`, "mm", { visaExp: "2027-03-01", cardNo: "AB1234567CD", at: now })));
  ok("担当者に知らせる在留期限は本人が書く。日だけ", A(await put(`${t}/visas/mm1`, "mm", { exp: "2027-03-01", at: now })) && D(await put(`${t}/visas/mm2`, "mm", { exp: "2027-03-01", at: now })) && D(await put(`${t}/visas/mm1`, "admin", { exp: "2027-03-01", at: now })) && D(await put(`${t}/visas/mm1`, "mm", { exp: "2027-03-01", at: now, no: "x" })) && D(await put(`${t}/visas/mm1`, "mm", { exp: "来年", at: now })));
  ok("在留期限を読めるのは本人と担当者だけ（現場リーダー、日本人スタッフ、ほかの外国人スタッフは読めない）", A(await get(`${t}/visas/mm1`, "mm")) && A(await get(`${t}/visas/mm1`, "admin")) && D(await get(`${t}/visas/mm1`, "lead")) && D(await get(`${t}/visas/mm1`, "ja")) && D(await get(`${t}/visas/mm1`, "mm2")));
  ok("本人がやめると消せる", D(await del(`${t}/visas/mm1`, "lead")) && A(await del(`${t}/visas/mm1`, "mm")) && D(await get(`${t}/visas/mm1`, "admin")) === false);
  ok("同意に、決まっていない項目は入れられない", D(await put(`${t}/private/mm1`, "mm", { condName: true, at: now, visa: "x" })));
  const iv = { uid: "mm1", step: 7, date: "2026-12-10", done: false, note: "", by: "ad1", at: now };
  ok("担当者は面談の予定を入れ、記録できる", A(await put(`${t}/interviews/v1`, "admin", iv)) && A(await put(`${t}/interviews/v1`, "admin", { ...iv, done: true, note: "仕事になれてきた" })));
  ok("面談は、現場リーダー、日本人スタッフ、本人は書けない", D(await put(`${t}/interviews/v2`, "lead", { ...iv, by: "ld1" })) && D(await put(`${t}/interviews/v2`, "ja", { ...iv, by: "ja1" })) && D(await put(`${t}/interviews/v2`, "mm", { ...iv, by: "mm1" })));
  ok("面談は外国人スタッフの分だけ。日付の形が決まっている", D(await put(`${t}/interviews/v3`, "admin", { ...iv, uid: "ja1" })) && D(await put(`${t}/interviews/v3`, "admin", { ...iv, date: "12/10" })));
  ok("面談の記録：本人と担当者は読める", A(await get(`${t}/interviews/v1`, "mm")) && A(await list(t, "interviews", "mm", ["uid", "mm1"])) && A(await get(`${t}/interviews/v1`, "admin")));
  ok("面談の記録：現場リーダー、日本人スタッフ、ほかの外国人スタッフは読めない", D(await get(`${t}/interviews/v1`, "lead")) && D(await get(`${t}/interviews/v1`, "ja")) && D(await get(`${t}/interviews/v1`, "mm2")) && D(await list(t, "interviews", "lead")));
  ok("担当者は入社日を入れられる（外国人スタッフの分だけ）", A(await patch(`${t}/members/mm1`, "admin", { startDate: "2026-11-03" })) && D(await patch(`${t}/members/ja1`, "admin", { startDate: "2026-11-03" })) && D(await patch(`${t}/members/mm1`, "admin", { startDate: "11/3" })));
  ok("入社日は、本人や現場リーダーは入れられない。担当者もほかの項目は変えられない", D(await patch(`${t}/members/mm1`, "mm", { startDate: "2026-01-01" })) && D(await patch(`${t}/members/mm1`, "lead", { startDate: "2026-01-01" })) && D(await patch(`${t}/members/mm1`, "admin", { role: "admin" })));
  ok("見た記録：担当者が残せる。読めるのは担当者だけ", A(await put(`${t}/accessLogs/a1`, "admin", { what: "consults", target: "", by: "ad1", at: now })) && A(await get(`${t}/accessLogs/a1`, "admin")) && D(await get(`${t}/accessLogs/a1`, "lead")));
  ok("見た記録は、直せない、消せない。ほかの人の名前で残せない", D(await patch(`${t}/accessLogs/a1`, "admin", { at: 1 })) && D(await del(`${t}/accessLogs/a1`, "admin")) && D(await put(`${t}/accessLogs/a2`, "admin", { what: "consults", target: "", by: "x", at: now })) && D(await put(`${t}/accessLogs/a3`, "lead", { what: "consults", target: "", by: "ld1", at: now })));
  // 設定（P0-4）
  const sup = { name: "見本支援機関", tel: "000-0000", url: "https://example.org", note: "", by: "ad1", at: now };
  ok("担当者は登録支援機関と、給与明細ガイドの確認を保存できる", A(await put(`${t}/settings/support`, "admin", sup)) && A(await put(`${t}/settings/payslip`, "admin", { ver: 1, by: "ad1", at: now })));
  ok("設定はチームの人が読める。ほかのチームは読めない", A(await get(`${t}/settings/support`, "mm")) && A(await list(t, "settings", "mm")) && D(await get(`${t}/settings/support`, "other")));
  ok("設定は担当者だけが書ける", D(await put(`${t}/settings/support`, "lead", { ...sup, by: "ld1" })) && D(await put(`${t}/settings/payslip`, "mm", { ver: 1, by: "mm1", at: now })));
  ok("ページは https だけ。決まっていない設定や項目は書けない", D(await put(`${t}/settings/support`, "admin", { ...sup, url: "javascript:alert(1)" })) && D(await put(`${t}/settings/other`, "admin", { ver: 1, by: "ad1", at: now })) && D(await put(`${t}/settings/payslip`, "admin", { ver: 1, by: "ad1", at: now, amount: 1 })));
  // 宿パック（27章の5）：入れるのは運営者のスクリプト（管理者の鍵）だけ。チームの人は読める。ほかのチームは読めない
  await put(`${t}/settings/pack`, "owner", { inn: "見本の宿", checked: false, lessons: [{ id: "inn-a", ver: 1 }], at: now });
  ok("宿パックはチームの人が読める。ほかのチームは読めない", A(await get(`${t}/settings/pack`, "mm")) && A(await get(`${t}/settings/pack`, "lead")) && D(await get(`${t}/settings/pack`, "other")));
  ok("宿パックはアプリから書けない（担当者も、運営者の印の人も）", D(await put(`${t}/settings/pack`, "admin", { inn: "x", checked: true, lessons: [], at: now })) && D(await put(`${t}/settings/pack`, "lead", { inn: "x", checked: true, lessons: [], at: now })) && D(await del(`${t}/settings/pack`, "admin")) && D(await put(`${t}/settings/pack`, "opf", { inn: "x", checked: true, lessons: [], at: now })));
  // 報連相（P1-5）
  ok("外国人スタッフは報連相を送れる", A(await put(`${t}/reports/h1`, "mm", { kind: 0, by: "mm1", at: now })));
  ok("報連相は「壊れています」「忘れ物」(7)まで。8はだめ", A(await put(`${t}/reports/h7`, "mm", { kind: 7, by: "mm1", at: now })) && D(await put(`${t}/reports/h8`, "mm", { kind: 8, by: "mm1", at: now })));
  ok("報連相は決まったボタンだけ。文は入れられない。ほかの人の名前では送れない", D(await put(`${t}/reports/h2`, "mm", { kind: 9, by: "mm1", at: now })) && D(await put(`${t}/reports/h2`, "mm", { kind: 1, by: "mm1", at: now, text: "302号室" })) && D(await put(`${t}/reports/h2`, "mm", { kind: 1, by: "mm2", at: now })) && D(await put(`${t}/reports/h2`, "ja", { kind: 1, by: "ja1", at: now })));
  ok("報連相：本人と日本の側は読める。ほかの外国人スタッフは読めない", A(await get(`${t}/reports/h1`, "mm")) && A(await get(`${t}/reports/h1`, "ja")) && A(await get(`${t}/reports/h1`, "lead")) && D(await get(`${t}/reports/h1`, "mm2")) && A(await list(t, "reports", "mm", ["by", "mm1"])));
  ok("日本の側は「見た」だけ付けられる", A(await patch(`${t}/reports/h1`, "ja", { seenAt: now, seenBy: "ja1" })) && D(await patch(`${t}/reports/h1`, "ja", { kind: 2 })) && D(await patch(`${t}/reports/h1`, "mm", { seenAt: now, seenBy: "mm1" })));
  // 名前、コード
  ok("自分の呼び名と同意は書ける", A(await patch(`${t}/members/mm1`, "mm", { nick: "ミン", consentAt: now })));
  ok("自分の言葉とふりがなの設定は書ける", A(await patch(`${t}/members/mm1`, "mm", { nick: "ミン", lang: "vi", ruby: false })));
  ok("言葉の設定に長すぎる値は入れられない", D(await patch(`${t}/members/mm1`, "mm", { nick: "ミン", lang: "toolonglang" })));
  ok("自分の役割は変えられない", D(await patch(`${t}/members/mm1`, "mm", { role: "admin" })));
  ok("ほかの人の呼び名は変えられない", D(await patch(`${t}/members/mm2`, "mm", { nick: "x" })));
  ok("気分は現場リーダーも読めない", D(await get(`${t}/moods/2026-12-06`, "lead")));
  ok("AIの記録は担当者だけが読める。だれも書けない", A(await get(`${t}/aiLogs/l1`, "admin")) && D(await get(`${t}/aiLogs/l1`, "lead")) && D(await get(`${t}/aiLogs/l1`, "ja")) && D(await put(`${t}/aiLogs/l2`, "admin", { kind: "x" })));
  // 無料の形（2026年12月12日）：担当者はアプリで自分のチームのコードを読み、作り直す。入る人は、入れたコード1つだけを読める
  const nd = (st) => st !== 403;
  ok("コード：担当者は自分のチームのコードだけ読める。ほかの人は読めない。招待は1つずつだけ読め、一覧は読めない", nd(await get("glbCodes/t1", "admin"))
    && D(await get("glbCodes/t1", "lead")) && D(await get("glbCodes/t1", "mm")) && D(await get("glbCodes/t1", "other")) && D(await get("glbCodes/t1", "nw"))
    && nd(await get("glbInvites/ABCD-EFGH", "nw")) && D(await get("glbInvites/abc", "nw")) && D(await list("", "glbInvites", "nw")) && D(await list("", "glbCodes", "admin")));
  // 今のマニュアル（PDF）から作った候補と、そこから作った決まり
  await put(`${t}/imports/i1`, "owner", { name: "客室.pdf", title: "客室", items: [], notes: [], by: "ad1", at: now });
  ok("マニュアルの候補は担当者だけが読める", A(await get(`${t}/imports/i1`, "admin")) && D(await get(`${t}/imports/i1`, "lead")) && D(await get(`${t}/imports/i1`, "ja")) && D(await get(`${t}/imports/i1`, "mm")) && D(await get(`${t}/imports/i1`, "other")));
  ok("マニュアルの候補は、だれも書けない（サーバーだけ）。担当者は消せる", D(await put(`${t}/imports/i2`, "admin", { name: "x" })) && D(await del(`${t}/imports/i1`, "lead")) && A(await del(`${t}/imports/i1`, "admin")));
  ok("マニュアルから作った決まり（ファイルの名前とページ）を足せる", A(await put(`${t}/rules/m1`, "admin", { ...rule, tr: {}, by: "ad1", src: "客室マニュアル", page: 3 })));
  ok("ページは数だけ。名前は120字まで", D(await put(`${t}/rules/m2`, "admin", { ...rule, by: "ad1", src: "x", page: "3" })) && D(await put(`${t}/rules/m3`, "admin", { ...rule, by: "ad1", src: "x".repeat(121) })));
  ok("マニュアルから作った言い方（ページつき）を足せる", A(await put(`${t}/phrases/m1`, "admin", { from: "ja", ja: "いらっしゃいませ", tr: {}, checked: {}, by: "ad1", at: now, page: 1 })) && D(await put(`${t}/phrases/m2`, "admin", { from: "ja", ja: "a", tr: {}, checked: {}, by: "ad1", at: now, page: 0 })));
  // 無料の形（サーバーの関数なし）：役割は members の文書で見る。コードで自分で入る（2026年12月12日）
  ok("役割は members で見る（クレームがなくても、members があれば読める）", A(await get(`${t}/rules/r1`, "noclaim")));
  await put("glbInvites/MMMM-1111", "owner", { team: "t1", role: "mm", at: now });
  ok("コードは1つずつなら読める。一覧は読めない", A(await get("glbInvites/MMMM-1111", "nw")) && D(await list("", "glbInvites", "nw")));
  const join = async (who, uid, code, role) => {
    const w = (path, f) => ({ update: { name: `projects/${P}/databases/(default)/documents/${path}`, fields: fields(f) } });
    const r = await fetch(`${FS}:commit`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${T[who]}` }, body: JSON.stringify({ writes: [w(`${t}/joins/${uid}`, { code, at: now }), w(`${t}/members/${uid}`, { role, nick: "", joinedAt: now })] }) });
    return r.status;
  };
  ok("コードの役割とちがう役割では入れない", D(await join("nw", "new1", "MMMM-1111", "admin")));
  ok("ほかの人の分は作れない", D(await join("nw", "new2", "MMMM-1111", "mm")));
  ok("コードで、自分で入れる（コードの役割だけ）", A(await join("nw", "new1", "MMMM-1111", "mm")) && A(await get(`${t}/rules/r1`, "nw")));
  ok("入ったときのコードは、だれも読めない", D(await get(`${t}/joins/new1`, "admin")) && D(await get(`${t}/joins/new1`, "nw")));
  ok("ないコードでは入れない", D(await join("nw2", "new2", "ZZZZ-9999", "mm")));
  ok("担当者はコードを作れる。担当者でない人は作れない", A(await put("glbInvites/NEWA-0001", "admin", { team: "t1", role: "ja", at: now })) && D(await put("glbInvites/NEWA-0002", "lead", { team: "t1", role: "ja", at: now })) && D(await put("glbInvites/NEWA-0003", "other", { team: "t1", role: "admin", at: now })));
  ok("今のコードの一覧は担当者だけ", A(await put("glbCodes/t1", "admin", { mm: "MMMM-1111", ja: "NEWA-0001", leader: "NEWA-0001", admin: "ABCD-EFGH" })) && A(await get("glbCodes/t1", "admin")) && D(await get("glbCodes/t1", "lead")));
  ok("担当者は自分のチームのコードを消せる", A(await del("glbInvites/NEWA-0001", "admin")) && D(await del("glbInvites/MMMM-1111", "other")));
  ok("自分のチームの印は本人だけ", A(await put("glbUsers/new1", "nw", { team: "t1" })) && D(await get("glbUsers/new1", "nw2")) && D(await put("glbUsers/new1", "nw", { team: "t1", role: "admin" })));
  ok("自分の members は消せる（ほかのチームに入り直すとき）。ほかの人のは消せない", D(await del(`${t}/members/mm2`, "nw")) && A(await del(`${t}/members/new1`, "nw")));

  // PDFの置き場所（Cloud Storage）：担当者が自分の場所にだけ、PDFだけを置ける。だれも読めない
  const ST = `${H}:9199/v0/b/${P}.appspot.com/o`;
  const up = async (who, path, type = "application/pdf") => (await fetch(`${ST}?name=${encodeURIComponent(path)}`, { method: "POST", headers: { "Content-Type": type, Authorization: `Bearer ${T[who]}` }, body: Buffer.from("%PDF-1.4 test") })).status;
  ok("担当者は、自分の場所にPDFを置ける", (await up("admin", "glbImports/t1/ad1/a.pdf")) === 200);
  ok("PDFでないもの、ほかの人の場所、ほかのチーム、担当者でない人は置けない", D(await up("admin", "glbImports/t1/ad1/b.pdf", "image/png")) && D(await up("admin", "glbImports/t1/ja1/c.pdf")) && D(await up("admin", "glbImports/t2/ad1/d.pdf")) && D(await up("lead", "glbImports/t1/ld1/e.pdf")) && D(await up("ja", "glbImports/t1/ja1/f.pdf")));
  ok("置いたPDFは、本人も読めない", D((await fetch(`${ST}/${encodeURIComponent("glbImports/t1/ad1/a.pdf")}?alt=media`, { headers: { Authorization: `Bearer ${T.admin}` } })).status));

  for (const [s, n, x] of results) console.log(`${s}  ${n}${x ? "  (" + x + ")" : ""}`);
  const ng = results.filter((r) => r[0] !== "OK").length;
  console.log(`\n${results.length}項目、NG ${ng}`); process.exit(ng ? 1 : 0);
})();
