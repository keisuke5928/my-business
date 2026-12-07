import { describe, expect, it } from "vitest";
import { clean, cleanLangs, cleanLevel, cleanLessonTr, hasMyanmar, lessonPlain, looksLike, parseJsonText, prompt, sampleInstr, sampleLessonTr, LANGS, type Instr, type LessonSrc } from "../src/lib/ai";
import lessons from "../config/lessons.json";
import { dangerKind } from "../src/lib/danger";
import { nextStreak, moodPatch, makeCode, ROLES, cleanAnswers, condFlags, condPatch, monthOf, prevMonth, needsFollow } from "../src/lib/team";
import reminders from "../config/reminders.json";
import consultCfg from "../config/consult.json";
import cards from "../config/cards.json";
import { PLACE_KINDS } from "../src/state";
import { NO_JOB } from "../src/lib/program";
import { buildRetired, cleanReason, maskText } from "../src/lib/retire";
import { CATS, cleanCat, crisisKind } from "../src/lib/crisis";
import L_ja from "../config/lang/ja.json";
import L_en from "../config/lang/en.json";
import L_vi from "../config/lang/vi.json";
import L_id from "../config/lang/id.json";
import L_my from "../config/lang/my.json";
import L_ne from "../config/lang/ne.json";
const langFiles: Record<string, { strings: unknown }> = { ja: L_ja, en: L_en, vi: L_vi, id: L_id, my: L_my, ne: L_ne };
import { STEPS, addDays, dayNo, daysUntil, inYearly, dueInterviews, isDate, nextInterview, stepIndex, taxNoticeOn, taxStartYear, type Interview } from "../src/lib/program";
import payslip from "../config/payslip.json";
import windows from "../config/windows.json";
import program from "../config/program.json";
import langsCfg from "../config/langs.json";
import examples from "../config/examples.json";
import ja from "../config/lang/ja.json";
import my from "../config/lang/my.json";
import en from "../config/lang/en.json";
import vi from "../config/lang/vi.json";
import id from "../config/lang/id.json";
import ne from "../config/lang/ne.json";

const FILES: Record<string, { strings: Record<string, unknown> }> = { ja, my, en, vi, id, ne };

describe("AIの答えを整える", () => {
  it("決まりの外の risk は空にする", () => { expect(clean("x2ja", { ja: "けがをしました", risk: "xxx" }, [])).toEqual({ ja: "けがをしました", risk: "" }); });
  it("コードの囲みがあっても読める", () => { expect(parseJsonText('```json\n{"a":1}\n```')).toEqual({ a: 1 }); });
  it("指示に、訳す言葉が全部入る", () => { const p = prompt("ja2x", ["my", "vi"]); expect(p).toContain("ミャンマー語"); expect(p).toContain("ベトナム語"); });
  it("頼んでいない言葉や、文字がちがう訳は捨てる", () => {
    const r = clean("ja2x", { tr: { my: { text: "ထပ်ပြောပါ", back: "もう一度" }, vi: { text: "もう一度", back: "" }, fr: { text: "Encore", back: "" } } }, ["my", "vi"]);
    expect(Object.keys((r as { tr: object }).tr)).toEqual(["my"]);
  });
  it("ふりがなは、文に入っている漢字とひらがなの読みだけ", () => {
    const r = clean("easy", { easy: "部屋を見ます", ruby: [["部屋", "へや"], ["窓", "まど"], ["見", "ミ"]], tr: {} }, []) as { ruby: string[][] };
    expect(r.ruby).toEqual([["部屋", "へや"]]);
  });
  it("訳す言葉は、決まった一覧の中だけ", () => { expect(cleanLangs(["my", "xx", "my", "ja", "ne"])).toEqual(["my", "ne"]); });
  it("文字の種類の見分け", () => { expect(looksLike("ne", "नमस्ते")).toBe(true); expect(looksLike("my", "hello")).toBe(false); expect(looksLike("en", "")).toBe(false); });
});
describe("指示とクイズ（P0-1）", () => {
  const q = (o: object) => ({ q: "何枚ですか？", choices: ["1枚", "2枚", "3枚"], answer: 1, tr: { my: { q: "ဘယ်နှစ်ထည်လဲ", choices: ["၁", "၂", "၃"] }, vi: { q: "何枚", choices: ["a", "b", "c"] } }, ...o });
  it("正しいクイズだけ残す（選択肢は3つ、答えは0〜2、訳は文字の種類を確かめる）", () => {
    const r = clean("instr", { easy: "タオルを 2枚 たたみます", quiz: [q({}), q({ answer: 5 }), q({ choices: ["a", "b"] }), q({ q: "" })] }, ["my", "vi"]) as Instr;
    expect(r.quiz).toHaveLength(1); expect(Object.keys(r.quiz[0].tr)).toEqual(["my"]);
  });
  it("危ない話題の印があると、クイズは作らない", () => {
    const r = clean("instr", { easy: "x", flags: ["allergy", "xxx", "quit"], quiz: [q({})] }, ["my"]) as Instr;
    expect(r.flags).toEqual(["allergy"]); expect(r.quiz).toEqual([]);
  });
  it("あいまいな言葉と、強い言い方を受け取る", () => {
    const r = clean("instr", { easy: "x", ambiguous: [{ word: "適当に", suggestion: "何枚？" }, { word: "" }], tone: [{ from: "早くしろ", to: "急いでお願いします" }, { from: "a" }] }, []) as Instr;
    expect(r.ambiguous).toEqual([{ word: "適当に", suggestion: "何枚？" }]); expect(r.tone).toHaveLength(1);
  });
  it("レベルは N5、N4、N3 だけ（ほかは N4）。指示の中に入る", () => { expect(cleanLevel("N1")).toBe("N4"); expect(cleanLevel("N5")).toBe("N5"); expect(prompt("instr", ["vi"], "N5")).toContain("ひらがな"); });
  it("AIが使えないときも、あいまいな言葉は見つける", () => { expect(sampleInstr("適当にまとめといて", ["en"], () => "x").ambiguous[0].word).toBe("適当に"); });
});
describe("教材（P0-2）", () => {
  const L = lessons.lessons as LessonSrc[];
  it("10本。idは重ならない。クイズは3択で、答えは0〜2", () => {
    expect(L).toHaveLength(10); expect(new Set(L.map((l) => l.id)).size).toBe(10);
    for (const l of L) { expect(l.quiz.length).toBeGreaterThan(0); for (const q of l.quiz) { expect(q.choices).toHaveLength(3); expect([0, 1, 2]).toContain(q.answer); } }
  });
  it("正解の位置が1つにかたよらない", () => { const n = [0, 1, 2].map((a) => L.flatMap((l) => l.quiz).filter((q) => q.answer === a).length); expect(Math.min(...n)).toBeGreaterThan(2); });
  it("ふりがなの書き方がこわれていない", () => { for (const v of JSON.stringify(lessons).match(/"[^"]*"/g) || []) expect(v).not.toMatch(/\{[^}]*\{|\{\}/); });
  it("避難誘導は入れない。アレルギーと苦情は手順を教えない注意がある", () => {
    expect(JSON.stringify(L)).not.toMatch(/避難/);
    expect(L.find((l) => l.id === "l05")!.note).toMatch(/アレルギー/); expect(L.find((l) => l.id === "l10")!.note).toMatch(/苦情/);
  });
  it("訳は、配列の数がそろっていて、その言葉の文字のときだけ使う", () => {
    const src = lessonPlain(L[0]);
    expect(cleanLessonTr(sampleLessonTr(src, "(sample)"), src, "en")).not.toBeNull();
    expect(cleanLessonTr(sampleLessonTr(src, "(sample)"), src, "my")).toBeNull();
    expect(cleanLessonTr({ ...sampleLessonTr(src, "x"), steps: ["a"] }, src, "en")).toBeNull();
  });
});
describe("言葉のファイル", () => {
  const keys = Object.keys(ja.strings);
  it("選べる言葉は6つで、全部ファイルがある", () => { expect(langsCfg.langs.map((l) => l.code)).toEqual(["ja", "en", "vi", "id", "my", "ne"]); expect(LANGS).toEqual(["en", "vi", "id", "my", "ne"]); });
  for (const [code, f] of Object.entries(FILES)) {
    it(`${code}：鍵がそろっていて、空がない`, () => {
      expect(Object.keys(f.strings).sort()).toEqual([...keys].sort());
      for (const k of keys) { const v = f.strings[k]; if (Array.isArray(v)) expect(v.length).toBe((ja.strings as unknown as Record<string, unknown[]>)[k].length); else expect(String(v).length).toBeGreaterThan(0); }
    });
  }
  it("ミャンマー語は Unicode（Zawgyi だけで使う並びがない）", () => {
    const all = Object.values(my.strings).flat().map(String).concat(examples.phrases.map((p) => p.my), examples.rules.flatMap((r) => [r.my, r.whyMy]));
    expect(all.every(hasMyanmar)).toBe(true); expect(all.filter((t) => /(^|\s)ေ/.test(t))).toEqual([]);
  });
  it("ネパール語はデーヴァナーガリー文字", () => { expect(Object.values(ne.strings).flat().every((t) => looksLike("ne", String(t)))).toBe(true); });
  it("やさしい日本語のふりがなの書き方がこわれていない", () => { for (const v of Object.values(ja.strings).flat()) expect(String(v)).not.toMatch(/\{[^}]*\{|\}[^{]*\}|\{\}/); });
});
describe("チームの決まり", () => {
  it("気分は1日1回。よくないが続くと数える", () => {
    const a = nextStreak(null, "2026-12-01", 1)!; expect(a.lowRun).toBe(1);
    expect(nextStreak(a, "2026-12-01", 3)).toBeNull();
    const b = nextStreak(a, "2026-12-03", 1)!; expect(b.lowRun).toBe(2);
    expect(moodPatch(null, "2026-12-03", b)).toEqual({ day: "2026-12-03", n1: 1, n2: 0, n3: 0, alert: 1 });
  });
  it("コードは見まちがえやすい字を使わない", () => { const c = makeCode((n) => new Uint8Array(n).map((_, i) => i * 37)); expect(c).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/); });
  it("役割は4つ", () => { expect([...ROLES]).toEqual(["mm", "ja", "leader", "admin"]); });
  it("急ぐ内容の見分け（日本語に訳したあと）", () => { expect(dangerKind("手をけがしました")).toBe("body"); });
});
describe("月1回のコンディションと、入社90日・1年目（P0-3）", () => {
  it("答えは4つ、どれも1〜3のときだけ受け取る", () => {
    expect(cleanAnswers([3, 2, 1, 3])).toEqual([3, 2, 1, 3]); expect(cleanAnswers([3, 2, 1])).toBeNull(); expect(cleanAnswers([3, 2, 4, 1])).toBeNull(); expect(cleanAnswers("3,2,1,3")).toBeNull();
  });
  it("月は日本時間。先月の計算は年をまたげる", () => { expect(monthOf(Date.parse("2026-11-30T16:00:00Z"))).toBe("2026-12"); expect(prevMonth("2027-01")).toBe("2026-12"); expect(prevMonth("2026-12")).toBe("2026-11"); });
  it("支えが要りそう：よくないがある、先月より2以上下がった、話したい", () => {
    expect(condFlags([3, 3, 3, 3], null, false)).toEqual({ low: false, worse: false, talk: false });
    expect(condFlags([3, 1, 3, 3], null, false).low).toBe(true);
    expect(condFlags([2, 2, 3, 3], [3, 3, 3, 3], false).worse).toBe(true); expect(condFlags([2, 3, 3, 3], [3, 3, 3, 3], false).worse).toBe(false);
    expect(needsFollow(condFlags([3, 3, 3, 3], null, true))).toBe(true);
  });
  it("人数だけを足す（だれの答えかは残さない）", () => {
    const a = condPatch(null, "2026-12", [3, 1, 2, 3], condFlags([3, 1, 2, 3], null, true));
    const b = condPatch(a, "2026-12", [3, 3, 3, 3], condFlags([3, 3, 3, 3], null, false));
    expect(b).toMatchObject({ month: "2026-12", answered: 2, low: 1, talk: 1, follow: 1, q1: [0, 0, 2], q2: [1, 0, 1], q3: [0, 1, 1] });
    expect(JSON.stringify(b)).not.toMatch(/uid|nick/);
  });
  it("時期と面談：入社日から数える", () => {
    expect(isDate("2026-12-01")).toBe(true); expect(isDate("2026-13-01")).toBe(false); expect(isDate("12/1")).toBe(false);
    expect(addDays("2026-12-25", 10)).toBe("2027-01-04"); expect(dayNo("2026-12-01", "2026-12-08")).toBe(7);
    expect(stepIndex("2026-12-10", "2026-12-07")).toBe(-1); expect(STEPS[stepIndex("2026-09-01", "2026-12-07")].day).toBe(90);
    const due = dueInterviews("2026-11-03", "2026-12-07", []); // 34日目：1週間と1か月の面談
    expect(due.map((x) => x.step)).toEqual([7, 30]);
    const iv = (o: Partial<Interview>): Interview => ({ id: "i", uid: "u", step: 7, date: "2026-11-10", done: true, note: "", by: "a", at: 0, ...o });
    expect(dueInterviews("2026-11-03", "2026-12-07", [iv({})]).map((x) => x.step)).toEqual([30]);
    expect(dueInterviews("2026-11-03", "2026-11-05", []).map((x) => x.step)).toEqual([7]); // 7日前から出る
    expect(nextInterview([iv({ done: false, date: "2026-12-20" }), iv({ done: false, date: "2026-12-10" }), iv({ done: false, date: "2026-12-01" })], "2026-12-07")!.date).toBe("2026-12-10");
  });
  it("時期の数と、外国人スタッフの画面の文の数がそろっている。評価に使わないと書いてある", () => {
    for (const f of Object.values(FILES)) expect((f.strings as Record<string, unknown[]>).stageMsgs).toHaveLength(STEPS.length);
    expect(STEPS.map((s) => s.day)).toEqual([...STEPS.map((s) => s.day)].sort((x, y) => x - y)); expect(STEPS[0].day).toBe(0);
    expect(program.notEval).toMatch(/評価や処分には使いません/); expect(ja.strings.condPrivacy).toMatch(/評価{ひょうか}や 処分{しょぶん}には 使{つか}いません/);
  });
  it("確認のあとに足した文言は、言葉ごとに「未確認の鍵」に入っている", () => {
    for (const f of Object.values(FILES) as unknown as { unchecked?: string[]; strings: object }[]) { expect(f.unchecked).toContain("condQs"); for (const k of f.unchecked!) expect(Object.keys(f.strings)).toContain(k); }
  });
});
describe("退職者（名前を外して残す）", () => {
  it("名前、メール、電話や部屋番号を外す", () => {
    expect(maskText("リンさんと302号室の件。電話 090-1234-5678、a@b.jp", ["リン", "", "A"])).toBe("（名前）さんと＊＊＊号室の件。電話 ＊＊＊、（メール）");
  });
  it("日付は入社何か月目にして残す。名前やuidは残さない", () => {
    const r = buildRetired({ n: 2, member: { nick: "リン", startDate: "2026-01-10", lang: "my", role: "mm" }, leftAt: "2026-07-20", reason: "home", names: ["リン"],
      ojt: [{ uid: "u1", lesson: "l01", level: 3, at: Date.parse("2026-02-20T00:00:00Z") }, { uid: "u1", lesson: "l02", level: 2, at: 0 }], lessons: [], interviews: [{ uid: "u1", step: 30, date: "2026-02-12", done: true, note: "リンは元気。" }],
      consults: [{ by: "u1", at: Date.parse("2026-05-01T00:00:00Z"), cat: "visa", crisis: "", risk: "" }], conds: [{ uid: "u1", month: "2026-03", a: [3, 2, 1, 3], talk: true }], reports: [{ kind: 1 }, { kind: 1 }], now: 1 });
    expect(r.label).toBe("退職者2"); expect(r.months).toBe(6); expect(r.startMonth).toBe("2026-01"); expect(r.ojt).toEqual([{ lesson: "l01", m: 1 }]);
    expect(r.interviews[0].note).toBe("（名前）は元気。"); expect(r.consults[0]).toEqual({ m: 3, cat: "visa", crisis: "", risk: "" }); expect(r.conds[0].m).toBe(1); expect(r.reports[1]).toBe(2);
    expect(JSON.stringify(r)).not.toMatch(/u1|リン/); expect(cleanReason("fired")).toBe("");
  });
  it("同意の文に、名前を外して使うことと、辞めたあとも残ることを書く", () => { for (const c of ["ja", "en", "vi", "id", "my", "ne"]) expect(((langFiles[c].strings as Record<string, unknown[]>).consent).length).toBe(6); });
});
describe("キャリア（P1-8）", () => {
  it("転職や求人の話は止める", () => { expect(NO_JOB.test("次は転職も")).toBe(true); expect(NO_JOB.test("求人を紹介")).toBe(true); expect(NO_JOB.test("1年ごろ、新しい人に教える役")).toBe(false); });
});
describe("指さしカードと地域ガイド（P1-7）", () => {
  it("カードは全部の言葉の訳がある。AIを使わない固定の文。病気の見立てや薬の名前はない", () => {
    const ids = cards.groups.flatMap((g) => g.items.map((x) => x.id)); expect(new Set(ids).size).toBe(ids.length);
    for (const g of cards.groups) for (const x of g.items) { for (const c of ["en", "vi", "id", "my", "ne"]) expect((x.tr as Record<string, string>)[c]?.length).toBeGreaterThan(0); expect(x.ja).not.toMatch(/飲んでください|診断|病名/); }
    for (const c of ["ja", "en", "vi", "id", "my", "ne"]) { const s = langFiles[c].strings as Record<string, unknown[]>; expect(s.cardGroups).toHaveLength(cards.groups.length); expect(s.placeKinds).toHaveLength(PLACE_KINDS.length); }
  });
});
describe("相談の種類と危ない言葉（P1-10）", () => {
  it("6つの言葉と日本語で見つける。ふつうの相談では出ない", () => {
    expect(crisisKind("パスポートを会社に取られて返してくれません")).toBe("papers");
    expect(crisisKind("The company took my passport")).toBe("papers");
    expect(crisisKind("Công ty giữ hộ chiếu của tôi")).toBe("papers");
    expect(crisisKind("Saya dipukul oleh senior")).toBe("violence");
    expect(crisisKind("寮に閉じ込められて外に出られない")).toBe("confine");
    expect(crisisKind("tôi muốn chết")).toBe("self");
    expect(crisisKind("သေချင်တယ်")).toBe("self");
    expect(crisisKind("मर्न मन लाग्छ")).toBe("self");
    expect(crisisKind("", "先輩に殴られました")).toBe("violence");
    expect(crisisKind("タオルのたたみ方がわかりません")).toBeNull(); expect(crisisKind("ခေါင်းကိုက်တယ်")).toBeNull(); expect(crisisKind("パスポートの更新はいつですか")).toBeNull();
  });
  it("種類は決まったものだけ。窓口は windows.json にあるもの。人材会社はない", () => {
    expect(cleanCat("visa")).toBe("visa"); expect(cleanCat("job")).toBe(""); expect(Object.keys(consultCfg.cats).sort()).toEqual([...CATS].sort());
    const ids = windows.items.map((w) => w.id);
    for (const v of [...Object.values(consultCfg.cats), ...Object.values(consultCfg.crisis)]) for (const id of v) expect(ids).toContain(id);
    for (const c of ["ja", "en", "vi", "id", "my", "ne"]) expect((langFiles[c].strings as Record<string, unknown>).ccats).toHaveLength(CATS.length);
  });
});
describe("リマインダー（P1-9）", () => {
  it("あと何日、毎年の期間", () => {
    expect(daysUntil("2027-03-01", "2027-02-27")).toBe(2); expect(daysUntil("2026-12-07", "2026-12-07")).toBe(0); expect(daysUntil("2026-12-01", "2026-12-07")).toBe(-6);
    expect(inYearly("2027-04-01", "03-15", "05-31")).toBe(true); expect(inYearly("2027-03-14", "03-15", "05-31")).toBe(false); expect(inYearly("2027-06-01", "03-15", "05-31")).toBe(false);
  });
  it("設定の数字", () => {
    expect(reminders.visaSoonDays).toBeGreaterThan(90); expect(reminders.visaHotDays).toBeLessThan(reminders.visaSoonDays); expect(reminders.teiki.url).toMatch(/^https:\/\/www\.moj\.go\.jp\//);
  });
});
describe("給与明細ガイドと住民税（P0-4）", () => {
  it("住民税：働き始めた次の年の6月ごろ。知らせは4月〜7月だけ", () => {
    expect(taxStartYear("2026-11-03")).toBe(2027);
    expect(taxNoticeOn("2026-11-03", "2027-03-31")).toBe(false); expect(taxNoticeOn("2026-11-03", "2027-05-10")).toBe(true); expect(taxNoticeOn("2026-11-03", "2027-08-01")).toBe(false); expect(taxNoticeOn(undefined, "2027-05-10")).toBe(false);
  });
  it("言葉の説明は、全部の言葉の訳がある。その言葉の文字で書いてある", () => {
    const ids = payslip.terms.map((x) => x.id); expect(new Set(ids).size).toBe(ids.length); expect(ids.length).toBeGreaterThanOrEqual(10);
    for (const x of payslip.terms) for (const c of LANGS) { const v = (x.tr as Record<string, string>)[c]; expect(v, `${x.id}:${c}`).toBeTruthy(); if (c === "my" || c === "ne") expect(looksLike(c, v)).toBe(true); }
    expect(Object.keys(payslip.checkedLangs).sort()).toEqual([...LANGS].sort());
  });
  it("金額や率は書かない（計算しない）", () => { for (const x of payslip.terms) expect(x.easy + Object.values(x.tr).join("")).not.toMatch(/円|¥|%|％|\d+\s*(yen|đồng|rupiah)/i); });
  it("窓口：ページは https。人材会社は入れない。確かめた日がある", () => {
    expect(windows.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const w of windows.items) { if (w.url) expect(w.url).toMatch(/^https:\/\/[a-z0-9.-]+\.go\.jp\//); expect(Object.keys(ja.strings)).toContain(w.key); expect(w.name).not.toMatch(/人材|派遣|紹介/); }
  });
});

// ---------- マニュアル（PDF）の読み取り ----------
import { cleanImport, manualPrompt, sampleImport, IMPORT } from "../src/lib/manual";
describe("マニュアルの読み取り", () => {
  it("見本の答えから、危ない話題と暗証番号は文を消してページだけ残す", () => {
    const r = cleanImport(sampleImport("客室マニュアル.pdf"));
    expect(r.title).toBe("客室マニュアル");
    expect(r.items.map((x) => x.ja).some((t) => /卵|暗証/.test(t))).toBe(false);
    expect(r.items.length).toBe(4);
    expect(r.notes).toEqual([{ topic: "allergy", page: 7 }, { topic: "secret", page: 8 }, { topic: "disaster", page: 9 }]);
  });
  it("形のおかしい答え、同じ文、短すぎる文、お客様の名前と部屋番号を外す", () => {
    const r = cleanImport({ items: [{ kind: "x", ja: "床をふく。", page: "3" }, { ja: "床をふく。" }, { ja: "a" }, { ja: "山田様は302号室です。" }, null], notes: [{ topic: "nope", page: 1 }] });
    expect(r.items).toEqual([{ kind: "rule", ja: "床をふく。", why: "", page: null }]);
    expect(r.notes).toEqual([{ topic: "secret", page: null }]);
    expect(cleanImport(null)).toEqual({ title: "", items: [], notes: [] });
  });
  it("数の上限と、言い方には理由をつけない", () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ kind: i ? "rule" : "phrase", ja: `決まり${i}をする。`, why: "わけ", page: 1 }));
    const r = cleanImport({ items: many });
    expect(r.items.length).toBe(IMPORT.maxItems);
    expect(r.items[0]).toEqual({ kind: "phrase", ja: "決まり0をする。", why: "", page: 1 });
  });
  it("指示文は、足さないことと、危ない話題を書き出さないことを言う", () => {
    const p = manualPrompt();
    expect(p).toMatch(/書いていないことを足さない/); expect(p).toMatch(/allergy/); expect(p).toMatch(/暗証番号/);
  });
});
