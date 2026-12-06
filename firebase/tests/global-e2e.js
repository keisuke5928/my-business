// 外国人スタッフ版を、幅390pxのブラウザで通しで試す（エミュレーター。AIは AI_FAKE=1 のにせもの）。
// 運営者がチームを作る → 日本人スタッフ、外国人スタッフ、担当者がコードで入る → 決まり、質問、気分、相談、訳の確認。
// 使い方: エミュレーターを動かしてから node tests/global-e2e.js
const { chromium } = require("playwright");
const P = "demo-yado", H = "http://127.0.0.1", APP = `${H}:5000/global/`;
const FN = `${H}:5001/${P}/asia-northeast1`, AU = `${H}:9099`;
const results = [];
const ok = (name, cond, extra) => results.push([cond ? "OK" : "NG", name, extra || ""]);
const OUT = process.env.SHOTS || "";
const shot = async (p, n) => { if (OUT) await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };

async function wipe() {
  await fetch(`${H}:8080/emulator/v1/projects/${P}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`${AU}/emulator/v1/projects/${P}/accounts`, { method: "DELETE" });
}
// 運営者：名前のないアカウントを作り、運営者の印をつけ、印の入った鍵を取り直す
async function operatorToken() {
  const s = await (await fetch(`${AU}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
  await fetch(`${AU}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts:update`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer owner" }, body: JSON.stringify({ localId: s.localId, customAttributes: JSON.stringify({ role: "operator" }) }) });
  const r = await (await fetch(`${AU}/securetoken.googleapis.com/v1/token?key=x`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=refresh_token&refresh_token=${s.refreshToken}` })).json();
  return r.id_token;
}
async function callFn(name, token, data) {
  const r = await fetch(`${FN}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  return { status: r.status, body: await r.json() };
}

(async () => {
  await wipe();
  const browser = await chromium.launch(), errors = [];
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message)); await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort()); return p;
  };
  const join = async (p, code) => { await p.goto(APP); await p.waitForSelector("#code", { timeout: 20000 }); await p.fill("#code", code); await p.click("#join"); await p.waitForSelector("#agree", { timeout: 20000 }); };
  const agree = async (p) => { await p.check("#agree"); await p.click("#start"); await p.waitForSelector("#nav button", { timeout: 10000 }); };
  try {
    // 運営者がチームを作る
    const op = await operatorToken();
    ok("運営者でない人はチームを作れない", (await callFn("glbTeamCreate", null, { name: "x" })).status !== 200);
    const made = await callFn("glbTeamCreate", op, { name: "見本旅館 客室" });
    ok("運営者がチームを作れる", made.status === 200, made.status);
    const codes = made.body.result.codes;
    ok("まちがったコードでは入れない", (await callFn("glbJoin", op, { code: "ZZZZ-ZZZZ" })).status !== 200);

    // 日本人スタッフ
    const ja = await newPage(); await join(ja, codes.ja); await agree(ja);
    await ja.click("#examples"); await ja.waitForSelector("[data-rule]"); ok("日本人スタッフ：例を入れる", (await ja.$$("[data-rule]")).length === 3);
    await ja.click("#addrule"); await ja.fill("#rja", "タオルは3つ折りにする。"); await ja.fill("#rwhy", "棚に同じ向きでそろえるため。"); await ja.click("#rtrans");
    await ja.waitForSelector("#rout .trans", { timeout: 20000 }); ok("決まりを訳す（逆翻訳つき）", /戻した日本語/.test(await ja.textContent("#rout"))); await ja.click("#rsave"); await ja.waitForTimeout(800);
    ok("決まりが4つになる", (await ja.$$("[data-rule]")).length === 4); await shot(ja, "g1-ja");

    // 外国人スタッフ
    const mm = await newPage(); await join(mm, codes.mm);
    ok("はじめはやさしい日本語（ふりがなつき）", (await mm.$$("ruby rt")).length > 0);
    await mm.click('[data-lang="my"]'); await mm.waitForSelector('[data-lang="my"].on');
    ok("同意はミャンマー語と日本語", /မစခင်/.test(await mm.textContent("main")) && /はじめる/.test(await mm.textContent("main")));
    await agree(mm); await mm.waitForSelector(".rule.fresh");
    ok("新しい決まりが4つ", (await mm.$$(".rule.fresh")).length === 4); await shot(mm, "g2-mm");
    await mm.click("[data-ok]"); await mm.waitForTimeout(800); ok("わかった", (await mm.$$(".rule.fresh")).length === 3);
    await mm.click("[data-ask]"); await mm.fill("#qtext", "ဘယ်မှာ ထားရမလဲ"); await mm.click("#qsend"); await mm.waitForTimeout(1500);
    ok("質問を送る", /Q\./.test(await mm.textContent("main")));
    await mm.click('#nav [data-tab="today"]'); await mm.click('[data-mood="1"]'); await mm.waitForFunction(() => /ပြောပြပြီး/.test(document.querySelector("main").textContent), null, { timeout: 10000 });
    ok("気分は1日1回", !(await mm.$("[data-mood]")));
    await mm.click("#rubybtn"); ok("ふりがなを消せる", await mm.evaluate(() => document.documentElement.classList.contains("noruby")));
    await mm.click("#rubybtn");
    await mm.fill("#ctext", "ခေါင်းကိုက်တယ်"); await mm.check("#anon"); await mm.click("#csend"); await mm.waitForTimeout(2000);

    // 言葉を切りかえる → 足りない訳をサーバーが足す
    await mm.click('#nav [data-tab="rules"]'); await mm.click('[data-lang="vi"]');
    await mm.waitForFunction(() => /bản dịch thử/.test(document.querySelector("main").textContent), null, { timeout: 20000 });
    ok("ベトナム語に切りかえると、訳が足される", /bản dịch thử/.test(await mm.textContent("main")));
    await mm.click('[data-lang="my"]'); await mm.waitForSelector('[data-lang="my"].on');

    // 現場リーダー：決まりは足せる。相談と気分は見えない
    const ld = await newPage(); await join(ld, codes.leader); await agree(ld);
    ok("現場リーダーは決まりを足せる画面", !!(await ld.$("#addrule")));
    ok("現場リーダーには相談とチームのタブがない", !(await ld.$('#nav [data-tab="consults"]')) && !(await ld.$('#nav [data-tab="team"]')));

    // 指示とクイズ（P0-1）
    await ja.click('#nav [data-tab="instr"]'); await ja.fill("#itext", "手が空いたら、適当に3階のリネンをまとめといて"); await ja.click("#iconv");
    await ja.waitForSelector("#ipreview", { timeout: 20000 });
    ok("指示：あいまいな言葉を知らせる", /適当に/.test(await ja.textContent("#iamb")));
    ok("指示：クイズができる", !!(await ja.$("#iquiz"))); await shot(ja, "g4-ja-instr");
    await ja.click("#isend"); await ja.waitForFunction(() => !document.querySelector("#ipreview") && document.querySelector("[data-instr]"), null, { timeout: 10000 });
    ok("日本人スタッフには、クイズの結果を出さない", /送りました/.test(await ja.textContent("[data-instr]")) && !/クイズ \d/.test(await ja.textContent("[data-instr]")));
    await ja.fill("#itext", "卵アレルギーのお客様の料理の出し方"); await ja.click("#iconv"); await ja.waitForSelector("#ipreview", { timeout: 20000 });
    ok("危ない話題は「直接伝えて」と出し、クイズは作らない", !!(await ja.$("#idanger")) && !(await ja.$("#iquiz")));
    await ja.click("text=やめる");
    await mm.click('#nav [data-tab="rules"]'); await mm.waitForSelector("#instrbanner", { timeout: 10000 }); ok("外国人スタッフに新しい指示の知らせ", true);
    await mm.click("#instrbanner"); await mm.waitForSelector("[data-iok]"); await shot(mm, "g5-mm-instr");
    await mm.click("[data-iok]"); await mm.waitForSelector('#quizbox [data-choice]'); await mm.click('[data-choice="0"]');
    ok("クイズの答え合わせが出る", !!(await mm.waitForSelector("#quizfb", { timeout: 5000 })));
    await mm.click("#quiznext"); await mm.waitForFunction(() => !document.querySelector("[data-iok]"), null, { timeout: 10000 });
    ok("わかったになり、知らせが消える", !(await mm.$("[data-iok]")) && !(await mm.$('#nav [data-tab="today"] .badge')));

    // 教材（P0-2）
    await mm.click('#nav [data-tab="learn"]'); await mm.waitForSelector("[data-lesson]");
    ok("教材が10本ある", (await mm.$$("[data-lesson]")).length === 10);
    await mm.click('[data-lesson="l01"]'); await mm.waitForFunction(() => /စမ်းသပ်/.test(document.querySelector("main").textContent), null, { timeout: 20000 });
    ok("教材が本人の言葉に訳される", true); await shot(mm, "g6-mm-lesson");
    await mm.click("#lquiz"); await mm.click('[data-choice="1"]'); await mm.click("#quiznext"); await mm.click('[data-choice="0"]'); await mm.click("#quiznext");
    await mm.waitForFunction(() => /✓ 2\/2/.test(document.querySelector("main").textContent), null, { timeout: 10000 }); ok("教材のクイズの結果が残る", true);
    await ld.click('#nav [data-tab="learn"]'); await ld.waitForSelector("#skillmap [data-cell]", { timeout: 10000 });
    ok("現場リーダーにスキルマップ（クイズの✓つき）", !!(await ld.waitForSelector('[data-cell$=":l01"] i', { timeout: 10000 })));
    await ld.click('[data-cell$=":l01"]'); await ld.click('#ojtsheet [data-lv="3"]'); await ld.waitForSelector('[data-cell$=":l01"].lv3', { timeout: 10000 });
    ok("現場リーダーがOJTを記録できる", true); await shot(ld, "g7-leader-skill");
    await mm.click("#lback"); await mm.waitForSelector("#myskills"); await mm.waitForFunction(() => /1 \/ 10/.test(document.querySelector("#myskills").textContent), null, { timeout: 10000 }); ok("本人の「できること」に出る", true);
    await ja.click('#nav [data-tab="learn"]'); await ja.waitForSelector("[data-lesson]");
    ok("日本人スタッフは教材とコツを見られる。スキルマップは見えない", !!(await ja.$("#guide")) && !(await ja.$("#skillmap")));

    // 担当者
    const ad = await newPage(); await join(ad, codes.admin); await agree(ad); await ad.waitForSelector("#code-mm", { timeout: 15000 });
    ok("担当者：コードが見える", (await ad.textContent("#code-mm")) === codes.mm);
    await ad.click('#nav [data-tab="instr"]'); await ad.waitForSelector("[data-instr]", { timeout: 10000 });
    ok("担当者：指示の結果（読んだ、わかった、クイズ）", /わかった 1\/1/.test(await ad.textContent("[data-instr]")) && /クイズ 100%/.test(await ad.textContent("[data-instr]")));
    await ad.click('#nav [data-tab="team"]'); await ad.waitForSelector("#code-mm");
    ok("気分は人数だけ", /よくない/.test(await ad.textContent("main")) && !/ミン/.test(await ad.textContent("main")));
    await shot(ad, "g3-admin");
    await ad.click('#nav [data-tab="consults"]'); await ad.waitForSelector(".consult", { timeout: 10000 });
    ok("相談が届く（名前なし、訳つき）", /名前なし/.test(await ad.textContent("main")) && /テスト訳/.test(await ad.textContent("main")));
    await ad.click('#nav [data-tab="check"]'); await ad.waitForSelector("[data-check]", { timeout: 10000 }); ok("確認する訳は言葉ごとに並ぶ", (await ad.$$('[data-check$=":vi"]')).length > 0 && (await ad.$$('[data-check$=":my"]')).length > 0); const n0 = (await ad.$$("[data-check]")).length; await ad.click("[data-check]"); await ad.waitForTimeout(800);
    ok("訳を確認済みにする", (await ad.$$("[data-check]")).length === n0 - 1, n0);

    // 日本人スタッフが答える → 外国人スタッフに見える
    await ja.click('#nav [data-tab="rules"]'); await ja.waitForSelector("[data-answer]", { timeout: 10000 }); await ja.fill("[data-answer]", "2階の棚に置きます。"); await ja.click(".q .btn");
    await mm.click('#nav [data-tab="rules"]'); await mm.waitForFunction(() => /A\./.test(document.querySelector("main").textContent), null, { timeout: 15000 }); ok("答えが外国人スタッフに届く", true);
    ok("日本人スタッフには相談のタブがない", !(await ja.$('#nav [data-tab="consults"]')));

    // コードを作り直すと、前のコードでは入れない
    ad.on("dialog", (d) => d.accept()); await ad.click('#nav [data-tab="team"]'); await ad.click("text=コードを作り直す");
    await ad.waitForFunction((c) => document.querySelector("#code-mm") && document.querySelector("#code-mm").textContent !== c, codes.mm, { timeout: 10000 });
    ok("作り直す前のコードでは入れない", (await callFn("glbJoin", op, { code: codes.mm })).status !== 200);
    ok("横にはみ出さない", !(await mm.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !(await ad.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  } catch (e) { results.push(["NG", "途中で止まった", e.message.split("\n")[0]]); }
  ok("画面のエラーなし", errors.length === 0, errors.slice(0, 2).join(" | "));
  await browser.close();
  for (const [s, n, x] of results) console.log(`${s}  ${n}${x !== "" ? "  (" + x + ")" : ""}`);
  const ng = results.filter((r) => r[0] !== "OK").length;
  console.log(`\n${results.length}項目、NG ${ng}`); process.exit(ng ? 1 : 0);
})();
