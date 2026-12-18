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
  const pages = [];
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(e.message)); await p.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort()); pages.push(p); return p;
  };
  const join = async (p, code) => { await p.goto(APP); await p.waitForSelector("#code", { timeout: 20000 }); await p.fill("#code", code); await p.click("#join"); await p.waitForSelector("#agree", { timeout: 20000 }); };
  // ふりがな（rt）を除いた文
  // たたんだカードを開き、中身が見えるまで待つ（描き直しと重なったときは、もう一度開く）
  const openFold = async (p, id, inner) => { for (let i = 0; i < 5; i++) { await p.$eval(id, (d) => { d.open = true; }); if (await p.waitForSelector(inner, { timeout: 2000 }).catch(() => null)) return; } throw new Error(`${id} が開かない`); };
  // 担当者の「記録と設定」（コードなど）は、たたんで出す（12月16日から）
  const openMore = async (p) => { await p.waitForSelector("#adminmore", { timeout: 15000 }); await openFold(p, "#adminmore", "#code-mm"); };
  const noRt = (p, sel) => p.$eval(sel, (e) => { const c = e.cloneNode(true); c.querySelectorAll("rt").forEach((r) => r.remove()); return c.textContent; });
  const agree = async (p) => { await p.check("#agree"); await p.click("#start"); await p.waitForSelector("#nav button", { timeout: 10000 }); };
  try {
    // 運営者がチームを作る
    const op = await operatorToken();
    ok("運営者でない人はチームを作れない", (await callFn("glbTeamCreate", null, { name: "x" })).status !== 200);
    // 運営者の入口（#op）：メールのリンクでログインして、画面でチームを作る
    const emailLogin = async (p, email) => {
      await p.goto(APP + "#op"); await p.waitForSelector("#opmail", { timeout: 20000 }); await p.fill("#opmail", email); await p.click("#opsend");
      await p.waitForSelector("#opmsg:not([hidden])", { timeout: 10000 });
      const oob = (await (await fetch(`${AU}/emulator/v1/projects/${P}/oobCodes`)).json()).oobCodes.filter((x) => x.email === email && x.requestType === "EMAIL_SIGNIN").pop();
      await p.goto(`${APP}?apiKey=demo-key&oobCode=${oob.oobCode}&mode=signIn&lang=ja`);
    };
    const opx = await newPage(); await emailLogin(opx, "someone@example.com"); await opx.waitForSelector("#opdenied", { timeout: 20000 });
    ok("運営者でないメールアドレスでは、チームを作る画面が出ない", !(await opx.$("#tname")));
    const opp = await newPage(); await emailLogin(opp, "operator@example.com"); await opp.waitForSelector("#tname", { timeout: 20000 });
    ok("運営者のリンクで開くと、#op に戻り、スタッフのタブは出ない", (await opp.evaluate(() => location.hash)) === "#op" && !(await opp.$("#nav button")));
    await shot(opp, "g0-op-login");
    await opp.fill("#tname", "見本旅館 客室"); await opp.click("#tmake"); await opp.waitForSelector("#tcodes code", { timeout: 20000 });
    const cs = await opp.$$eval("#tcodes code", (els) => els.map((e) => e.textContent));
    const codes = { admin: cs[0], leader: cs[1], ja: cs[2], mm: cs[3] };
    ok("運営者が画面でチームを作り、4つのコードを受け取る", cs.length === 4 && cs.every((c) => /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c)), cs.join(","));
    await shot(opp, "g0-op-made");
    await opp.click("#oplogout"); await opp.waitForSelector("#opmail", { timeout: 20000 }); ok("運営者がログアウトできる", true);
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
    // 外国人スタッフは「今日」から始まる（12月12日から）。決まりのタブへ
    await agree(mm); await mm.click('#nav [data-tab="rules"]'); await mm.waitForSelector(".rule.fresh");
    ok("新しい決まりが4つ", (await mm.$$(".rule.fresh")).length === 4); await shot(mm, "g2-mm");
    await mm.click("[data-ok]"); await mm.waitForTimeout(800); ok("わかった", (await mm.$$(".rule.fresh")).length === 3);
    await mm.click("[data-ask]"); await mm.fill("#qtext", "ဘယ်မှာ ထားရမလဲ"); await mm.click("#qsend"); await mm.waitForTimeout(1500);
    ok("質問を送る", /Q\./.test(await mm.textContent("main")));
    await mm.click('#nav [data-tab="today"]'); await mm.click('[data-mood="1"]'); await mm.waitForFunction(() => /ပြောပြပြီး/.test(document.querySelector("main").textContent), null, { timeout: 10000 });
    ok("気分は1日1回", !(await mm.$("[data-mood]")));
    // 月1回のコンディション（P0-3）
    await openFold(mm, "#cond", "#cond [data-cq]"); // 12月12日から、たたんで出す
    await mm.waitForSelector("#cond [data-cq]"); ok("今月の調子：4問", (await mm.$$("#cond [data-cq]")).length === 4);
    for (const [i, v] of [[0, 3], [1, 1], [2, 2], [3, 3]]) await mm.click(`#cond [data-cq="${i}"] [data-cv="${v}"]`);
    await mm.check("#condtalk"); await mm.click("#condsend"); await mm.waitForSelector("#conddone", { timeout: 10000 });
    ok("今月の調子を答えると、答えた印と、つらいときの案内が出る", !!(await mm.$("#cond .warnbox")) && !(await mm.$("#condsend")));
    ok("評価や処分に使わないと、本人の画面に出る", /評価や\s*処分には\s*使いません/.test(await noRt(mm, "#cond"))); await shot(mm, "g8-mm-cond");
    await mm.click("#rubybtn"); ok("ふりがなを消せる", await mm.evaluate(() => document.documentElement.classList.contains("noruby")));
    await mm.click("#rubybtn");
    // 相談の種類と、危ない言葉の窓口（P1-10）
    await openFold(mm, "#consult", "#ccats"); // 相談も、たたんで出す
    await mm.click('#ccats [data-ccat="visa"]'); await mm.waitForSelector("#catwins");
    ok("相談の種類を選ぶと、その窓口が出る（ビザは在留の窓口）", !!(await mm.$('#catwins [data-win="imm"]')) && !(await mm.$("#crisis")));
    await mm.fill("#ctext", "ခေါင်းကိုက်တယ်"); ok("ふつうの相談では、急ぎの窓口は出ない", !(await mm.$("#crisis")));
    await mm.fill("#ctext", "会社にパスポートを取られて、返してくれません"); await mm.waitForSelector("#crisis", { timeout: 5000 });
    ok("パスポートを取られたと書くと、送る前に窓口が出る", (await mm.getAttribute("#crisis", "data-kind")) === "papers" && !!(await mm.$('#crisis [data-win="imm"]'))); await shot(mm, "g14-mm-crisis");
    await mm.click("#crisisclose"); await mm.fill("#ctext", "ခေါင်းကိုက်တယ်"); await mm.check("#anon"); await mm.click("#csend"); await mm.waitForTimeout(2000);
    ok("送ったあと、選んだ種類は外れる", !(await mm.$("#catwins")));
    await mm.fill("#ctext", "先輩に殴られました"); await mm.click("#csend"); await mm.waitForSelector("#crisis", { timeout: 10000 }); await mm.click("#crisisclose");

    // 言葉を切りかえる → 足りない訳をサーバーが足す
    await mm.click('#nav [data-tab="rules"]'); await mm.click('[data-lang="vi"]');
    await mm.waitForFunction(() => /bản dịch thử/.test(document.querySelector("main").textContent), null, { timeout: 20000 });
    ok("ベトナム語に切りかえると、訳が足される", /bản dịch thử/.test(await mm.textContent("main")));
    await mm.click('[data-lang="my"]'); await mm.waitForSelector('[data-lang="my"].on');

    // 現場リーダー：決まりは足せる。相談と気分は見えない
    const ld = await newPage(); await join(ld, codes.leader); await agree(ld);
    ok("現場リーダーは「今日やること」から始まる", !!(await ld.$("#ltoday"))); await ld.click('#nav [data-tab="rules"]');
    ok("現場リーダーは決まりを足せる画面", !!(await ld.$("#addrule")));
    ok("現場リーダーには相談とチームのタブがない", !(await ld.$('#nav [data-tab="consults"]')) && !(await ld.$('#nav [data-tab="team"]')));

    // 指示（P0-1）。答え合わせ（クイズ）は12月12日にやめた（docs 23章1の7の17）
    // ふだんは指示書のひな形。自由に書く指示は「自由に書いて送る」を開く
    await ja.click('#nav [data-tab="instr"]'); await ja.click("#freeinstr summary"); await ja.fill("#itext", "手が空いたら、適当に3階のリネンをまとめといて"); await ja.click("#iconv");
    await ja.waitForSelector("#ipreview", { timeout: 20000 });
    ok("指示：あいまいな言葉を知らせる", /適当に/.test(await ja.textContent("#iamb")));
    ok("指示：クイズは作らない（答え合わせはやめた）", !(await ja.$("#iquiz"))); await shot(ja, "g4-ja-instr");
    await ja.click("#isend"); await ja.waitForFunction(() => !document.querySelector("#ipreview") && document.querySelector("[data-instr]"), null, { timeout: 10000 });
    ok("日本人スタッフには、クイズの結果を出さない", /送りました/.test(await ja.textContent("[data-instr]")) && !/クイズ \d/.test(await ja.textContent("[data-instr]")));
    await ja.fill("#itext", "卵アレルギーのお客様の料理の出し方"); await ja.click("#iconv"); await ja.waitForSelector("#ipreview", { timeout: 20000 });
    ok("危ない話題は「直接伝えて」と出し、クイズは作らない", !!(await ja.$("#idanger")) && !(await ja.$("#iquiz")));
    await ja.click("text=やめる");
    await mm.click('#nav [data-tab="rules"]'); await mm.waitForSelector("#instrbanner", { timeout: 10000 }); ok("外国人スタッフに新しい指示の知らせ", true);
    await mm.click("#instrbanner"); await mm.waitForSelector("[data-iok]"); await shot(mm, "g5-mm-instr");
    await mm.click("[data-iok]"); ok("「わかった」を押すだけで、答え合わせは出ない", !(await mm.$("#quizbox")));
    await mm.waitForFunction(() => !document.querySelector("[data-iok]"), null, { timeout: 10000 });
    ok("わかったになり、知らせが消える", !(await mm.$("[data-iok]")) && !(await mm.$('#nav [data-tab="today"] .badge')));

    // 教材（P0-2）
    await mm.click('#nav [data-tab="learn"]'); await mm.waitForSelector("[data-lesson]");
    ok("教材が10本ある", (await mm.$$("[data-lesson]")).length === 10);
    await mm.click('[data-lesson="l01"]'); await mm.waitForSelector('[data-open="l01"] h1.l1[lang="my"]', { timeout: 20000 });
    // 訳は前もって作ったもの（config/lessonTr）を使う。なければサーバーが作る
    ok("教材が本人の言葉に訳される", /[\u1000-\u109F]/.test(await mm.textContent('[data-open="l01"] h1.l1'))); await shot(mm, "g6-mm-lesson");
    // 2回の確かめ：1回目は日本語だけ（ここでは「わかりません」を2回）、2回目は本人の言葉で正しく答える → 日本語が課題
    // 問いの数と答えは教材の設定から読む（教材に問いが足されても動くように）
    const L01 = require("../../apps/global/config/lessons.json").lessons.find((l) => l.id === "l01").quiz.map((q) => q.answer);
    await mm.click("#lquiz"); for (let i = 0; i < L01.length; i++) await mm.click('#quizbox [data-choice="dk"]');
    await mm.click("#chknext"); for (const a of L01) { await mm.click(`#quizbox [data-choice="${a}"]`); await mm.click("#quiznext"); }
    ok("確かめの結果が本人の言葉で出る（日本語が課題、「わかりません」と言えた）", !!(await mm.waitForSelector('#chkres[data-cat="lang"]', { timeout: 10000 })) && /နားမလည်ပါ/.test(await mm.$eval("#chkres", (e) => e.textContent)));
    await shot(mm, "g6b-mm-check"); await mm.click("#chkclose");
    await mm.waitForFunction(() => (n) => new RegExp(`✓ ${n}/${n}`).test(document.querySelector("main").textContent), L01.length, { timeout: 10000 }); ok("教材のクイズの結果が残る", true);
    await ld.click('#nav [data-tab="learn"]'); await ld.waitForSelector("#skillmap [data-cell]", { timeout: 10000 });
    ok("現場リーダーにスキルマップ（確かめの印つき）", !!(await ld.waitForSelector('[data-cell$=":l01"] i[data-cat="lang"]', { timeout: 10000 })));
    ok("現場リーダーに「教えるところ」が出る（教材ごと、日本語が課題）", !!(await ld.$('#toteach [data-teach="l01"]')) && /日本語が課題 1人/.test(await ld.$eval("#toteach", (e) => e.textContent))); await shot(ld, "g7a-leader-toteach");
    await ld.click('[data-cell$=":l01"]'); await ld.click('#ojtsheet [data-lv="3"]'); await ld.waitForSelector('[data-cell$=":l01"].lv3', { timeout: 10000 });
    ok("現場リーダーがOJTを記録できる", true); await shot(ld, "g7-leader-skill");
    await mm.click("#lback"); await mm.waitForSelector("#myskills"); await mm.waitForFunction(() => /1\s*\/\s*10/.test(document.querySelector("#myskills").textContent), null, { timeout: 10000 }); ok("本人の「できること」に出る", true);
    ok("本人の「できるようになったこと」に教材が出る（23章8の1）", !!(await mm.$('#selfdone [data-lesson="l01"]')));
    await ja.click('#nav [data-tab="learn"]'); await ja.waitForSelector("[data-lesson]");
    ok("日本人スタッフは教材とコツを見られる。スキルマップは見えない", !!(await ja.$("#guide")) && !(await ja.$("#skillmap")));

    // 担当者
    const ad = await newPage(); ad.on("dialog", (d) => d.accept()); await join(ad, codes.admin); await agree(ad); await openMore(ad);
    ok("担当者：コードが見える", (await ad.textContent("#code-mm")) === codes.mm);
    await ad.click('#nav [data-tab="instr"]'); await ad.waitForSelector("[data-instr]", { timeout: 10000 });
    ok("担当者：指示の結果（読んだ、わかった）", /わかった 1\/1/.test(await ad.textContent("[data-instr]")));
    await ad.click('#nav [data-tab="team"]'); await openMore(ad);
    ok("気分は人数だけ", /よくない/.test(await ad.textContent("main")) && !/ミン/.test(await ad.textContent("main")));
    // コンディション、スタッフ、面談、見た記録（P0-3）
    ok("担当者：コンディションは人数だけ", /今月答えた人 1人/.test(await ad.textContent("#condadmin")) && !(await ad.$("#namedlist")));
    ok("担当者：今日やることに「支えが要りそうな人」（だれかは出ない）", /支えが要りそうな人が 1人/.test(await ad.textContent("#todo")));
    const named = async () => { await ad.reload(); await ad.waitForSelector("#condnamed", { timeout: 15000 }); await ad.click("#condnamed"); await ad.waitForSelector("#namedlist", { timeout: 10000 }); return ad.textContent("#namedlist"); };
    let nl = await named(); ok("「話したい」の人は名前が出る。答えは、同意がないので出ない", /話したい/.test(nl) && /答えは見せない/.test(nl));
    await mm.click('#nav [data-tab="today"]'); await openFold(mm, "#cond", "#condname"); await mm.check("#condname"); await mm.waitForTimeout(800);
    nl = await named(); ok("本人が「名前つきで見せていい」を選ぶと、答えも見える", /よくない/.test(nl) && !/答えは見せない/.test(nl));
    await mm.uncheck("#condname"); await mm.waitForTimeout(800);
    nl = await named(); ok("本人が取り消すと、すぐに答えは見えなくなる", /答えは見せない/.test(nl));
    ok("名前つきのコンディションを見た記録が残る", /名前つきのコンディション/.test(await ad.textContent("#access")));
    ok("チームの外の人は、名前つきのコンディションを見られない", (await callFn("glbCondNamed", op, { team: "x" })).status !== 200);
    const jst = (n) => new Date(Date.now() + 9 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
    await ad.click("[data-staff]"); await ad.waitForSelector("#staffsheet"); await ad.fill("#startdate", jst(35)); await ad.click("#savestart");
    await ad.waitForFunction(() => /今の時期：1か月/.test(document.querySelector("#staffsheet")?.textContent || ""), null, { timeout: 10000 });
    ok("入社日を入れると、今の時期とすることが出る", /給与明細/.test(await ad.textContent("#staffsheet")));
    await ad.selectOption("#ivstep", "7"); await ad.fill("#ivdate", jst(28)); await ad.click("#ivadd"); await ad.waitForSelector("[data-ivdone]", { timeout: 10000 });
    await ad.fill("[data-ivnote]", "生活になれてきた。"); await ad.click("[data-ivdone]"); await ad.waitForFunction(() => /終わった/.test(document.querySelector("#staffsheet")?.textContent || "") && !document.querySelector("[data-ivdone]"), null, { timeout: 10000 });
    ok("面談を予定し、記録できる", true); await shot(ad, "g9-admin-staff"); await ad.click("#staffsheet >> text=閉じる");
    ok("今日やることに、1か月の面談が出る（1週間は終わったので出ない）", /1か月の面談/.test(await ad.textContent("#todo")) && !/1週間の面談/.test(await ad.textContent("#todo")));
    ok("スタッフの記録を開いた記録が残る", /スタッフの面談の記録/.test(await ad.textContent("#access")));
    await mm.click('#nav [data-tab="today"]'); await mm.waitForSelector("#stage", { timeout: 10000 });
    ok("本人に、何日目かと面談の記録が出る", /35/.test(await mm.textContent("#stage")) && /生活になれてきた/.test(await mm.textContent("#stage")));
    await ld.click('#nav [data-tab="today"]'); await ld.waitForSelector("#ltoday", { timeout: 10000 });
    ok("現場リーダー：今日やること（OJT）。コンディションとスタッフの記録は出ない", /1\s*\/\s*10/.test(await ld.textContent("main")) && !(await ld.$("#condadmin")) && !(await ld.$("#staff")) && !/生活になれてきた/.test(await ld.textContent("main")));
    await shot(ld, "g10-leader-today");
    // 報連相（P1-5）
    await mm.click('#nav [data-tab="today"]'); await mm.waitForSelector("#hrs [data-hr]"); ok("報連相のボタンが8つ", (await mm.$$("#hrs [data-hr]")).length === 8);
    await mm.click('#hrs [data-hr="1"]'); await mm.waitForSelector("#myhrs", { timeout: 10000 });
    await ja.click('#nav [data-tab="rules"]'); await ja.waitForSelector("#reports [data-seen]", { timeout: 10000 });
    ok("日本人スタッフに報告が届く（名前つき、日本語）", /手伝ってください/.test(await ja.textContent("#reports"))); await shot(ja, "g12-ja-report");
    await ja.click("#reports [data-seen]"); await mm.waitForFunction(() => / မြင်ပြီး|見ました/.test(document.querySelector("#myhrs")?.textContent || ""), null, { timeout: 10000 });
    ok("「見た」を押すと本人に「見ました」と出る", !(await ja.$("#reports")));
    // 給与明細ガイド、住民税、窓口（P0-4）
    await mm.click('#nav [data-tab="life"]'); await mm.waitForSelector("#payslip", { timeout: 10000, state: "attached" });
    // 「生活」のカードは、たたんで出す。開けた形は描き直しても残る
    await mm.$$eval("#payslip, #guide, #pcards, #career, #help, #visa", (ds) => ds.forEach((d) => { d.open = true; }));
    ok("給与明細ガイドは、担当者が確かめるまで「担当者に聞いて」", !!(await mm.$("#paywait")) && !(await mm.$("[data-term]")));
    ok("公的な窓口が出る（電話とページ）", (await mm.$$("[data-win]")).length >= 4 && !!(await mm.$('[data-win="fresc"] a[href^="tel:"]')));
    ok("住民税：始まる年の見込みが出る（金額は出ない）", new RegExp(String(Number(jst(35).slice(0, 4)) + 1)).test(await mm.textContent("#tax")) && !/円/.test(await mm.textContent("#tax")));
    await ad.click('#nav [data-tab="consults"]'); await openFold(ad, "#payset", "#payapprove"); await ad.click("#payapprove"); await ad.waitForSelector("#payok", { timeout: 10000 });
    await openFold(ad, "#supset", "#supname");
    await ad.fill("#supname", "見本登録支援機関"); await ad.fill("#suptel", "000-1111-2222"); await ad.click("#supsave"); await ad.waitForTimeout(800);
    await mm.waitForSelector("[data-term]", { timeout: 10000 });
    // 「未確認」の札は担当者だけに出す（12月13日から）
    ok("担当者が確かめると、言葉の説明が出る（ミャンマー語。未確認の札は本人には出さない）", (await mm.$$("[data-term]")).length === require("../../apps/global/config/payslip.json").terms.length && /基本給/.test(await mm.textContent("#payslip")) && !(await mm.$("#payslip .tag.warn")));
    ok("宿が登録した登録支援機関が出る", /見本登録支援機関/.test(await mm.textContent("#supportorg"))); await shot(mm, "g11-mm-life");
    // 地域生活ガイドと指さしカード（P1-7）
    ok("地域ガイドは、のせる前は「まだありません」", !!(await mm.$("#guideempty")));
    await ad.click('#nav [data-tab="consults"]'); await openFold(ad, "#guideset", "#pladd"); await ad.selectOption("#plkind", "hospital"); await ad.fill("#plname", "見本クリニック"); await ad.fill("#pltel", "0000-11-2222"); await ad.fill("#plhours", "9:00〜17:00"); await ad.fill("#plurl", "https://example.com/map"); await ad.click("#pladd");
    await mm.waitForSelector("#guide [data-place]", { timeout: 10000 });
    ok("担当者がのせると、外国人スタッフの「生活」に出る（電話と地図）", /見本クリニック/.test(await mm.textContent("#guide")) && !!(await mm.$('#guide a[href^="tel:"]')));
    await mm.click('[data-cgroup="hospital"] summary'); await mm.click('[data-pcard="h3"]'); await mm.waitForSelector("#showsheet");
    ok("指さしカードを押すと、日本語が大きく出る", /ここが痛いです/.test(await mm.textContent("#showsheet .big"))); await shot(mm, "g15-mm-card"); await mm.click("#showsheet .btn:not(.ghost)");
    // キャリア（P1-8）
    ok("キャリア：説明がないときは「担当者に聞いて」", !!(await mm.$("#careerwait")) && /\d+\s*\/\s*10/.test(await mm.textContent("#careerskill")));
    await openFold(ad, "#careerset", "#cartext");
    await ad.fill("#cartext", "転職もできます"); await ad.click("#carsave"); await ad.waitForTimeout(800);
    ok("転職の話は保存できない", !!(await mm.$("#careerwait")));
    await ad.fill("#cartext", "1. 宿の中で：1年ごろ、新しい人に教える役をお願いします。"); await ad.click("#carsave");
    await mm.waitForSelector("#career .pre", { timeout: 15000 });
    ok("担当者が書くと、訳と最終更新が出る", !!(await mm.$('#career .pre[lang="my"]')) && /\d{4}-\d{2}-\d{2}/.test(await mm.textContent("#career"))); await shot(mm, "g16-mm-career");
    // 在留期限のリマインダー（P1-9）
    await mm.fill("#visaexp", jst(-50)); await mm.click("#visasave"); await mm.waitForSelector("#visaalert", { timeout: 10000 });
    ok("在留期限が近いと、本人に知らせが出る（あと50日）", /50/.test(await mm.textContent("#visaalert")));
    await ad.click('#nav [data-tab="team"]'); await ad.waitForSelector("#todo"); await ad.waitForTimeout(800);
    ok("知らせる前は、担当者には出ない", !/在留期限/.test(await ad.textContent("#todo")));
    await mm.check("#visashare"); await ad.waitForFunction(() => /在留期限/.test(document.querySelector("#todo")?.textContent || ""), null, { timeout: 10000 });
    ok("「担当者にも知らせる」で担当者の今日やることに出る", /あと50日/.test(await ad.textContent("#todo"))); await shot(mm, "g13-mm-visa"); await shot(ad, "g13-admin-visa");
    await mm.uncheck("#visashare"); await ad.waitForFunction(() => !/在留期限/.test(document.querySelector("#todo")?.textContent || ""), null, { timeout: 10000 });
    ok("やめると担当者から見えなくなる", true);
    await shot(ad, "g3-admin");
    await ad.click('#nav [data-tab="consults"]'); await ad.waitForSelector(".consult", { timeout: 10000 });
    ok("相談が届く（名前なし、訳つき）", /名前なし/.test(await ad.textContent("main")) && /テスト訳/.test(await ad.textContent("main")));
    ok("危ない言葉の相談には「急ぎ」の印と、本人の安全を確かめる案内", /急ぎ：暴力/.test(await ad.textContent("main")) && /本人の安全/.test(await ad.textContent("main")) && /ビザ、在留/.test(await ad.textContent("main")));
    await ad.click('#nav [data-tab="check"]'); await ad.waitForSelector("[data-check]", { timeout: 10000 }); ok("確認する訳は言葉ごとに並ぶ", (await ad.$$('[data-check$=":vi"]')).length > 0 && (await ad.$$('[data-check$=":my"]')).length > 0); const n0 = (await ad.$$("[data-check]")).length; await ad.click("[data-check]"); await ad.waitForTimeout(800);
    ok("訳を確認済みにする", (await ad.$$("[data-check]")).length === n0 - 1, n0);

    // 日本人スタッフが答える → 外国人スタッフに見える
    await ja.click('#nav [data-tab="rules"]'); await ja.waitForSelector("[data-answer]", { timeout: 10000 }); await ja.fill("[data-answer]", "2階の棚に置きます。"); await ja.click(".q .btn");
    await mm.click('#nav [data-tab="rules"]'); await mm.waitForFunction(() => /A\./.test(document.querySelector("main").textContent), null, { timeout: 15000 }); ok("答えが外国人スタッフに届く", true);
    ok("日本人スタッフには相談のタブがない", !(await ja.$('#nav [data-tab="consults"]')));

    // コードを作り直すと、前のコードでは入れない
    await ad.click('#nav [data-tab="team"]'); await openMore(ad); await ad.click("text=コードを作り直す");
    await ad.waitForFunction((c) => document.querySelector("#code-mm") && document.querySelector("#code-mm").textContent !== c, codes.mm, { timeout: 10000 });
    ok("作り直す前のコードでは入れない", (await callFn("glbJoin", op, { code: codes.mm })).status !== 200);
    ok("横にはみ出さない", !(await mm.evaluate(() => document.documentElement.scrollWidth > innerWidth)) && !(await ad.evaluate(() => document.documentElement.scrollWidth > innerWidth)));

    // 今のマニュアル（PDF）から、決まりと言い方を作る（担当者だけ）
    ok("担当者でない人は、マニュアルを読みとれない", (await callFn("glbImport", op, { team: "t1", path: "glbImports/t1/x/a.pdf" })).status !== 200);
    await ja.click('#nav [data-tab="rules"]'); await ja.waitForSelector("#addrule"); ok("日本人スタッフには、マニュアルのボタンが出ない", !(await ja.$("#manual")));
    await ad.click('#nav [data-tab="rules"]'); await ad.waitForSelector("#manual", { timeout: 10000 });
    const rules0 = (await ad.$$("[data-rule]")).length;
    await ad.click("#manual"); await ad.waitForSelector("#mfile");
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
    await ad.setInputFiles("#mfile", { name: "客室マニュアル.pdf", mimeType: "application/pdf", buffer: pdf }); await ad.click("#mread");
    await ad.waitForSelector("#mreview", { timeout: 30000 });
    ok("候補が出る（決まり3こ、言い方1こ）", (await ad.$$("[data-item]")).length === 4 && /決まり 3こ、言い方 1こ/.test(await ad.textContent("#mreview")));
    const notes = await ad.textContent("#mnotes");
    ok("アレルギー、暗証番号、災害は、文を出さずにページだけ出す", /p\.7：アレルギー/.test(notes) && /p\.8：個人のことや番号/.test(notes) && /p\.9：災害/.test(notes) && !/卵|1234/.test(await ad.textContent("#mreview")));
    const left = await (await fetch(`${H}:9199/v0/b/${P}.appspot.com/o?prefix=${encodeURIComponent("glbImports/")}`, { headers: { Authorization: "Bearer owner" } })).json();
    ok("読みとったPDFは、すぐ消える", !(left.items || []).filter((x) => !x.name.startsWith("glbImports/t1/")).length, JSON.stringify(left).slice(0, 80));
    await shot(ad, "g18-admin-manual");
    await ad.uncheck('[data-ion="2"]'); await ad.fill('[data-ija="0"]', "出勤したら、鏡で身だしなみを確かめる。");
    ok("選んだ数が、保存のボタンに出る", /3こ/.test(await ad.textContent("#msave")));
    await ad.click("#msave"); await ad.waitForSelector("#mreview", { state: "detached", timeout: 60000 });
    await ad.waitForFunction((n) => document.querySelectorAll("[data-rule]").length === n + 2, rules0, { timeout: 15000 });
    const mtxt = await ad.textContent("main");
    ok("選んだ決まりだけが、マニュアルのページつきで保存される", /鏡で身だしなみ/.test(mtxt) && /マニュアル p\.2/.test(mtxt) && !/シーツは、角を/.test(mtxt));
    await ad.waitForFunction(() => [...document.querySelectorAll("[data-rule]")].filter((e) => /マニュアル/.test(e.textContent)).every((e) => /訳は未確認/.test(e.textContent)), null, { timeout: 30000 });
    ok("保存した決まりは、チームの言葉に訳され、訳は未確認と出る", true);
    await ad.click("#manual"); await ad.waitForSelector("#mfile"); await ad.waitForTimeout(800);
    ok("保存した候補は、残らない", !(await ad.$("[data-imp]"))); await ad.click(".sheet-bg", { position: { x: 5, y: 5 } });
    await mm.click('#nav [data-tab="talk"]'); await mm.waitForTimeout(500);
    await mm.click('#nav [data-tab="rules"]'); await mm.waitForFunction(() => /鏡で身だしなみ/.test(document.querySelector("main").textContent), null, { timeout: 15000 });
    ok("外国人スタッフに、マニュアルから作った決まりが届く", true);

    // 退職（名前を外して残す）
    ok("チームの外の人は退職にできない", (await callFn("glbRetire", op, { team: "t1", uid: "x", leftAt: "2026-12-07", reason: "home" })).status !== 200);
    await ad.click('#nav [data-tab="team"]'); await ad.click("[data-staff]"); await ad.waitForSelector("#staffsheet"); await ad.click("#retire"); await ad.waitForSelector("#retiresheet");
    await ad.selectOption("#leftreason", "home"); await shot(ad, "g17-admin-retire"); await ad.click("#retirego");
    await ad.waitForSelector("#retired [data-retired]", { timeout: 20000 }); await ad.waitForFunction(() => !document.querySelector("[data-staff]"), null, { timeout: 10000 }).catch(() => {});
    ok("退職にすると、在職者から外れ、退職者の一覧に名前なしで出る", !(await ad.$("[data-staff]")) && /退職者1/.test(await ad.textContent("#retired")) && /国に帰った/.test(await ad.textContent("#retired")));
    await ad.click("#retired [data-retired]"); await ad.waitForSelector("#retiredsheet");
    ok("退職者の記録に、入社何か月目と面談の記録が残る", /か月目/.test(await ad.textContent("#retiredsheet")) && /一人でできた教材/.test(await ad.textContent("#retiredsheet"))); await shot(ad, "g17-admin-retired"); await ad.click("#retiredsheet .btn");
    await ad.click('#nav [data-tab="consults"]'); await ad.waitForSelector(".consult");
    ok("相談は残り、名前とのつながりが外れる", (await ad.$$(".consult")).length >= 2 && !/名前の入力なし/.test(await ad.textContent("main")));
    await mm.reload(); await mm.waitForTimeout(3000);
    ok("退職した人は、チームの中を見られない", !(await mm.$('#nav [data-tab="life"]')));
  } catch (e) { if (OUT) for (const [i, p] of pages.entries()) await p.screenshot({ path: `${OUT}/stop-${i}.png` }).catch(() => {});
    if (process.env.E2E_DEBUG) console.error(e.message);
    if (process.env.E2E_DEBUG) for (const p of pages) console.error(await p.evaluate(() => [...document.querySelectorAll("details[id]")].map((d) => `${d.id}:${d.open}`).join(" ")).catch(() => ""));
    results.push(["NG", "途中で止まった", `${e.message.split("\n")[0]} ${((e.stack || "").match(/global-e2e\.js:(\d+)/) || [])[0] || ""}`]); }
  ok("画面のエラーなし", errors.length === 0, errors.slice(0, 2).join(" | "));
  await browser.close();
  for (const [s, n, x] of results) console.log(`${s}  ${n}${x !== "" ? "  (" + x + ")" : ""}`);
  const ng = results.filter((r) => r[0] !== "OK").length;
  console.log(`\n${results.length}項目、NG ${ng}`); process.exit(ng ? 1 : 0);
})();
