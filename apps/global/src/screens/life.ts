// P0-4：生活のタブ（外国人スタッフ）と、その設定（担当者）。
//   給与明細ガイド：AIは使わない。人が確かめた言葉の説明だけ。金額は計算しない。明細の写真や金額は保存しない。
//   住民税：始まる時期の見込みだけ（入社日から）。金額は出さない。
//   くわしい相談：宿が登録した登録支援機関と、公的な窓口。相談の中身は外に送らない。
import { addDoc, deleteDoc, setDoc } from "firebase/firestore";
import { PLACE_KINDS, S, col, ref, rerender, teamLangs, type Place } from "../state";
import { ja2x } from "../ai";
import lessons from "../../config/lessons.json";
import { NO_JOB } from "../lib/program";
import { h, toast } from "../ui";
import { busy, notChecked, showSheet, toastBi } from "../common";
import { bi, curLang, t, textBi, tl, rb, type Bi } from "../i18n";
import { jstDay } from "../lib/team";
import { daysUntil, isDate, taxNoticeOn, taxStartYear } from "../lib/program";
import rem from "../../config/reminders.json";
import cards from "../../config/cards.json";
import { staffLangBar } from "./start";
import pay from "../../config/payslip.json";
import windows from "../../config/windows.json";

type Term = { id: string; ja: string; easy: string; tr: Record<string, string> };
const TERMS = pay.terms as Term[];
const today = () => jstDay(Date.now());
// 外国人スタッフに出してよいか：運営者が確かめた（checked）か、チームの担当者が今の版を確かめた
export const payReady = (): boolean => pay.checked || S.payOk?.ver === pay.ver;
const safeUrl = (u?: string) => (u && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : "");
const telHref = (s: string) => `tel:${s.replace(/[^0-9+]/g, "")}`;

// 住民税のお知らせ（外国人スタッフの「今日」と「生活」に出す）
export function taxCard(always = false): HTMLElement | null {
  const sd = S.me?.startDate;
  if (!isDate(sd) || (!always && !taxNoticeOn(sd, today()))) return null;
  const y = taxStartYear(sd), w = t("taxWhen"), x: Bi = { l: w.l.replace("%y", String(y)), ja: w.ja.replace("%y", String(y)) };
  return h("section", { class: "card", id: "tax" }, h("h2", null, bi(t("taxTitle"))), h("p", { class: "warnbox" }, bi(x)), h("p", null, bi(t("taxWhy"))));
}

// ---------- 在留期限（P1-9）。日だけを本人の private に持つ。担当者に知らせるときだけ visas/{uid} に写す ----------
const fill = (x: Bi, n: number, y: string): Bi => ({ l: x.l.replace("%n", String(n)).replace("%y", y), ja: x.ja.replace("%n", String(n)).replace("%y", y) });
// 今日の画面に出す知らせ（期限の visaSoonDays 日前から）
export function visaAlert(): HTMLElement | null {
  const exp = S.priv?.visaExp; if (!isDate(exp)) return null;
  const n = daysUntil(exp, today()); if (n > rem.visaSoonDays) return null;
  return h("section", { class: "card hot", id: "visaalert" }, h("h2", null, bi(t("visaTitle"))),
    h("p", { class: "warnbox" }, bi(n < 0 ? t("visaOver") : fill(t("visaLeft"), n, exp))), n >= 0 ? h("p", null, bi(t("visaApply"))) : null,
    h("button", { class: "btn ghost", onclick: () => { S.tab = "life"; rerender(); } }, textBi(t("helpTitle"))));
}
async function saveVisa(exp: string, share: boolean): Promise<void> {
  await setDoc(ref(`private/${S.uid}`), { visaExp: exp, visaShare: share, at: Date.now() }, { merge: true });
  if (share && exp) await setDoc(ref(`visas/${S.uid}`), { exp, at: Date.now() }); else await deleteDoc(ref(`visas/${S.uid}`));
}
function visaForm(): HTMLElement {
  const p = S.priv || {};
  const date = h("input", { type: "date", id: "visaexp", value: p.visaExp || "" });
  const share = h("input", { type: "checkbox", id: "visashare", checked: !!p.visaShare }) as HTMLInputElement;
  const go = async (exp: string) => { try { await saveVisa(exp, share.checked); toastBi(t("sent")); } catch (e) { toast("保存できませんでした"); } };
  share.onchange = () => { void go(isDate(p.visaExp) ? p.visaExp! : ""); };
  return h("section", { class: "card", id: "visa" }, h("h2", null, bi(t("visaTitle"))), h("p", { class: "sub" }, textBi(t("visaNote"))),
    h("div", { class: "row wrap" }, date,
      h("button", { class: "btn", id: "visasave", onclick: () => { if (!isDate(date.value)) { toast("日付を入れてください"); return; } void go(date.value); } }, textBi(t("visaSave"))),
      p.visaExp ? h("button", { class: "btn ghost", id: "visadel", onclick: () => { void go(""); } }, textBi(t("visaDel"))) : null),
    h("label", { class: "check" }, share, bi(t("visaShare"))), h("p", { class: "sub" }, textBi(t("visaShareNote"))),
    h("a", { class: "link", href: rem.visaUrl, target: "_blank", rel: "noopener noreferrer" }, textBi(t("openPage"))));
}

type Win = (typeof windows.items)[number];
// 宿が登録した登録支援機関と、公的な窓口。ids を渡すと、その窓口だけ（P1-10 の相談の種類、危ない言葉）
export function windowCards(ids?: string[], full = false): (HTMLElement | null)[] {
  const s = S.support, url = safeUrl(s?.url);
  const list = ids ? ids.map((id) => windows.items.find((w) => w.id === id)).filter((w): w is Win => !!w) : windows.items;
  return [s?.name ? h("div", { class: "card small win supportorg", id: full ? "supportorg" : null }, h("span", { class: "sub" }, textBi(t("supportOrg"))), h("b", null, s.name),
      s.tel ? h("a", { class: "btn ghost", href: telHref(s.tel) }, `📞 ${s.tel}`) : null, url ? h("a", { class: "link", href: url, target: "_blank", rel: "noopener noreferrer" }, textBi(t("openPage"))) : null,
      s.note ? h("p", { class: "sub" }, s.note) : null) : null,
    list.length ? h("ul", { class: "cards" }, list.map((w) => h("li", { class: "card small win", "data-win": w.id },
      h("b", null, w.name), curLang() !== "ja" ? h("span", { class: "sub", lang: "en" }, w.en) : null,
      h("p", null, bi(t(w.key as never))),
      w.tel ? h("a", { class: "btn ghost", href: telHref(w.tel) }, `📞 ${w.tel}`) : null,
      w.url ? h("a", { class: "link", href: w.url, target: "_blank", rel: "noopener noreferrer" }, textBi(t("openPage"))) : null))) : null];
}
// ---------- 地域生活ガイドと指さしカード（P1-7） ----------
const ymd = (ms: number) => new Date(ms + 9 * 3600000).toISOString().slice(0, 10);
function guide(): HTMLElement {
  const kinds = tl("placeKinds");
  const groups = PLACE_KINDS.map((k, i) => ({ k, label: kinds[i], list: S.places.filter((p) => p.kind === k).sort((a, b) => a.name.localeCompare(b.name, "ja")) })).filter((g) => g.list.length);
  const last = S.places.reduce((a, p) => Math.max(a, p.at || 0), 0);
  return h("section", { class: "card", id: "guide" }, h("h2", null, bi(t("guideTitle"))),
    groups.length ? [h("p", { class: "sub" }, textBi(t("guideNote"))),
      ...groups.map((g) => h("div", { class: "pgroup" }, h("h3", null, bi(g.label)),
        h("ul", { class: "cards" }, g.list.map((p) => { const u = safeUrl(p.url);
          return h("li", { class: "card small win", "data-place": p.id }, h("b", { lang: "ja" }, p.name),
            p.hours ? h("span", { class: "sub", lang: "ja" }, `🕘 ${p.hours}`) : null, p.note ? h("p", { lang: "ja" }, p.note) : null,
            h("div", { class: "row wrap" }, p.tel ? h("a", { class: "btn ghost", href: telHref(p.tel) }, `📞 ${p.tel}`) : null,
              u ? h("a", { class: "link", href: u, target: "_blank", rel: "noopener noreferrer" }, textBi(t("mapOpen"))) : null)); })))),
      h("p", { class: "sub" }, `${textBi(t("updated"))} ${ymd(last)}`)]
      : h("p", { class: "empty", id: "guideempty" }, bi(t("guideEmpty"))));
}
function pointCards(): HTMLElement {
  const lang = curLang(), names = tl("cardGroups"), ok = lang === "ja" || (cards.checkedLangs as Record<string, boolean>)[lang];
  return h("section", { class: "card", id: "pcards" }, h("h2", null, bi(t("cardsTitle"))), h("p", { class: "sub" }, textBi(t("cardsNote"))),
    cards.groups.map((g, i) => h("details", { class: "pgroup", "data-cgroup": g.id }, h("summary", null, `${g.icon} `, bi(names[i])),
      h("ul", { class: "cards" }, g.items.map((x) => { const tr = lang === "ja" ? "" : (x.tr as Record<string, string>)[lang] || "";
        return h("li", null, h("button", { class: "card small pcard", "data-pcard": x.id, onclick: () => showSheet(x.ja, "ja", tr, lang) },
          h("span", { class: "jbig", lang: "ja" }, x.ja), tr ? h("span", { class: "sub", lang }, tr) : null)); })))),
    !ok ? notChecked() : null, h("p", { class: "sub" }, `${textBi(t("updated"))} ${cards.updated}`));
}

// ---------- キャリアロードマップ（P1-8）。転職や求人はのせない ----------
function career(): HTMLElement {
  const lang = curLang(), c = S.career, url = safeUrl(c?.url);
  const done = new Set(S.ojt.filter((o) => o.uid === S.uid && o.level === 3).map((o) => o.lesson)).size, total = lessons.lessons.length;
  const sk = t("careerSkill"), fill2 = (s: string) => s.replace("%n", String(done)).replace("%y", String(total));
  const tr = lang !== "ja" ? c?.tr?.[lang]?.text : "";
  return h("section", { class: "card", id: "career" }, h("h2", null, bi(t("careerTitle"))),
    h("p", { id: "careerskill" }, bi({ l: fill2(sk.l), ja: fill2(sk.ja) })),
    h("button", { class: "btn ghost", onclick: () => { S.tab = "learn"; rerender(); } }, textBi(t("careerSeeSkill"))),
    h("h3", null, bi(t("careerSys"))),
    c?.text ? [tr ? h("p", { class: "pre", lang }, tr) : null, tr ? notChecked() : null,
      tr ? h("details", null, h("summary", null, textBi(t("careerJa"))), h("p", { class: "pre", lang: "ja" }, c.text)) : h("p", { class: "pre", lang: "ja", id: "careertext" }, c.text),
      url ? h("a", { class: "link", href: url, target: "_blank", rel: "noopener noreferrer" }, textBi(t("openPage"))) : null,
      h("p", { class: "sub" }, `${textBi(t("updated"))} ${ymd(c.at || 0)}`)]
      : h("p", { class: "empty", id: "careerwait" }, bi(t("careerWait"))),
    h("p", { class: "sub" }, textBi(t("careerNote"))));
}

function windowList(): HTMLElement {
  return h("section", { class: "card", id: "help" }, h("h2", null, bi(t("helpTitle"))), h("p", { class: "sub" }, textBi(t("helpNote"))),
    ...windowCards(undefined, true),
    h("p", { class: "sub" }, `${textBi(t("winCheck"))}　${textBi(t("updated"))} ${windows.updated}`));
}

export function mmLife(): HTMLElement {
  const lang = curLang(), trOk = lang === "ja" || (pay.checkedLangs as Record<string, boolean>)[lang];
  return h("div", { class: "view" }, staffLangBar(), visaAlert(), taxCard(true),
    h("section", { class: "card", id: "payslip" }, h("h2", null, bi(t("payTitle"))),
      payReady() ? [h("p", { class: "sub" }, textBi(t("payNote"))),
        h("ul", { class: "terms" }, TERMS.map((x) => h("li", { "data-term": x.id }, h("p", { class: "jbig", lang: "ja" }, x.ja),
          lang !== "ja" && x.tr[lang] ? h("p", { lang }, x.tr[lang]) : null, h("p", { class: "ja sub" }, rb(x.easy))))),
        !trOk ? notChecked() : null,
        h("p", { class: "sub" }, `${textBi(t("updated"))} ${pay.updated}`)]
        : h("p", { class: "empty", id: "paywait" }, bi(t("payWait")))),
    guide(), pointCards(), career(), visaForm(), windowList());
}

// ---------- 担当者：生活のタブの設定（相談のタブの下に出す） ----------
export function adminLifeSettings(): HTMLElement {
  const s = S.support || {};
  const name = h("input", { id: "supname", maxlength: "60", value: s.name || "", placeholder: "例：〇〇登録支援機関" });
  const tel = h("input", { id: "suptel", maxlength: "20", inputmode: "tel", value: s.tel || "", placeholder: "電話番号" });
  const url = h("input", { id: "supurl", maxlength: "200", value: s.url || "", placeholder: "https://…（なくてもよい）" });
  const note = h("input", { id: "supnote", maxlength: "100", value: s.note || "", placeholder: "受付の時間、話せる言葉など" });
  const save = h("button", { class: "btn", id: "supsave", onclick: async () => {
    if (url.value.trim() && !safeUrl(url.value.trim())) { toast("https:// で始まるページを入れてください"); return; }
    busy(save, true);
    try { await setDoc(ref("settings/support"), { name: name.value.trim(), tel: tel.value.trim(), url: url.value.trim(), note: note.value.trim(), by: S.uid, at: Date.now() }); toast("保存しました"); } catch (e) { toast("保存できませんでした"); }
    busy(save, false);
  } }, "保存する");
  const ok = payReady();
  // 地域生活ガイドの登録（P1-7）
  const KJ = ["病院", "役所", "店（スーパー、薬局）", "駅、バス", "銀行、郵便局", "そのほか"];
  const pk = h("select", { id: "plkind" }, PLACE_KINDS.map((k, i) => h("option", { value: k }, KJ[i]))) as HTMLSelectElement;
  const pn = h("input", { id: "plname", maxlength: "60", placeholder: "名前（例：〇〇クリニック）" }) as HTMLInputElement;
  const pt = h("input", { id: "pltel", maxlength: "20", inputmode: "tel", placeholder: "電話番号（なくてもよい）" }) as HTMLInputElement;
  const ph = h("input", { id: "plhours", maxlength: "60", placeholder: "時間（例：9:00〜17:00、日曜休み）" }) as HTMLInputElement;
  const pn2 = h("input", { id: "plnote", maxlength: "200", placeholder: "ひとこと（例：宿から歩いて10分。外国語の問診票あり）" }) as HTMLInputElement;
  const pu = h("input", { id: "plurl", maxlength: "300", placeholder: "地図のページ https://…（なくてもよい）" }) as HTMLInputElement;
  const padd = h("button", { class: "btn", id: "pladd", onclick: async () => {
    const d = { kind: pk.value, name: pn.value.trim(), tel: pt.value.trim(), hours: ph.value.trim(), note: pn2.value.trim(), url: pu.value.trim(), by: S.uid, at: Date.now() };
    if (!d.name) { toast("名前を入れてください"); return; }
    if (d.url && !safeUrl(d.url)) { toast("https:// で始まるページを入れてください"); return; }
    busy(padd as HTMLButtonElement, true);
    try { await addDoc(col("places"), d); toast("のせました"); rerender(); } catch (e) { toast("保存できませんでした"); }
    busy(padd as HTMLButtonElement, false);
  } }, "のせる");
  const places = [...S.places].sort((a: Place, b: Place) => PLACE_KINDS.indexOf(a.kind as never) - PLACE_KINDS.indexOf(b.kind as never));
  // キャリアの説明（P1-8）
  const ct = h("textarea", { id: "cartext", rows: "8", maxlength: "1500", placeholder: "例：\n1. 宿の中で：3か月ごろ、一人で客室の仕事ができる → 1年ごろ、新しい人に教える役\n2. 在留資格：今の資格と、次に目指せること（公的なページで確かめて書く）\n3. 試験：いつ、どこで受けられるか\n4. 相談先：担当者、登録支援機関" }) as HTMLTextAreaElement;
  ct.value = S.career?.text || "";
  const cu = h("input", { id: "carurl", maxlength: "300", value: S.career?.url || "", placeholder: "公的なページ https://…（なくてもよい）" }) as HTMLInputElement;
  const csave = h("button", { class: "btn", id: "carsave", onclick: async () => {
    const text = ct.value.trim(), u = cu.value.trim();
    if (NO_JOB.test(text)) { toast("転職や求人、人材紹介の話は書けません"); return; }
    if (u && !safeUrl(u)) { toast("https:// で始まるページを入れてください"); return; }
    busy(csave as HTMLButtonElement, true);
    let tr: Record<string, { text: string; back: string }> = {};
    if (text) try { tr = (await ja2x(text, teamLangs())).tr; } catch (e) { toast("訳せませんでした。日本語だけ保存します"); }
    try { await setDoc(ref("settings/career"), { text, url: u, tr, by: S.uid, at: Date.now() }); toast("保存しました"); } catch (e) { toast("保存できませんでした"); }
    busy(csave as HTMLButtonElement, false);
  } }, "保存して訳す");
  return h("div", { id: "lifeset" },
    h("section", { class: "card", id: "careerset" }, h("h2", null, "キャリアの説明（外国人スタッフの「生活」）"),
      h("ol", { class: "plain small" }, h("li", null, "宿の中で次に目指せること（仕事、役割）と、在留資格や試験の説明を、やさしい日本語で書いてください。"), h("li", null, "転職や、ほかの会社、求人の紹介は書かないでください（保存できません）。"), h("li", null, "制度は変わります。公的なページで確かめてから書いてください。保存した日が「最終更新」として出ます。"), h("li", null, "保存すると、チームの外国人スタッフの言葉にAIが訳します。訳は「未確認」と出ます。")),
      S.career?.at ? h("p", { class: "sub", id: "carat" }, `最終更新 ${ymd(S.career.at)}`) : null, ct, cu, csave),
    h("section", { class: "card", id: "guideset" }, h("h2", null, "地域生活ガイド（外国人スタッフの「生活」）"),
      h("ol", { class: "plain small" }, h("li", null, "病院、役所、店、駅、銀行や郵便局など、公共の場所や、だれでも使える店をのせてください。"), h("li", null, "電話番号と時間は、のせる前に確かめてください。最後にのせた日が「最終更新」として出ます。"), h("li", null, "病院の文は、指さしカード（決まった文）を使います。どの病院がよいかや、病気のことは書かないでください。")),
      places.length ? h("ul", { class: "cards" }, places.map((p) => h("li", { class: "card small row wrap", "data-plrow": p.id }, h("span", null, h("b", null, p.name), `（${KJ[PLACE_KINDS.indexOf(p.kind as never)] || p.kind}）`),
        h("button", { class: "btn ghost", "data-pldel": p.id, onclick: async () => { if (!confirm(`「${p.name}」を消しますか？`)) return; try { await deleteDoc(ref(`places/${p.id}`)); } catch (e) { toast("消せませんでした"); } } }, "消す")))) : h("p", { class: "empty" }, "まだありません。"),
      pk, pn, pt, ph, pn2, pu, padd),
    h("section", { class: "card" }, h("h2", null, "給与明細ガイド（外国人スタッフの「生活」）"),
      h("ol", { class: "plain small" }, h("li", null, "AIは使いません。言葉の意味だけを出し、金額は計算しません。"), h("li", null, "宿の明細と言葉がちがうことがあります。中身を読んで、よければ「確かめました」を押してください。押すまで、外国人スタッフには「担当者に聞いてください」と出ます。"), h("li", null, `最終更新 ${pay.updated}（版 ${pay.ver}）。訳は、その言葉が分かる人が確かめるまで「未確認」と出ます。`)),
      h("details", null, h("summary", null, `中身を読む（${TERMS.length}こ）`), h("ol", { class: "plain" }, TERMS.map((x) => h("li", null, h("b", null, x.ja), "：", rb(x.easy))))),
      ok ? h("p", { class: "ok", id: "payok" }, pay.checked ? "確認ずみ（運営者）" : `確かめました（${new Date(S.payOk!.at || 0).toLocaleDateString("ja-JP")}）`)
        : h("button", { class: "btn", id: "payapprove", onclick: async () => { if (!confirm("中身を読んで、宿の明細と合っていることを確かめましたか？")) return; try { await setDoc(ref("settings/payslip"), { ver: pay.ver, by: S.uid, at: Date.now() }); toast("外国人スタッフに出しました"); } catch (e) { toast("保存できませんでした"); } } }, "中身を確かめました（外国人スタッフに出す）")),
    h("section", { class: "card" }, h("h2", null, "くわしい相談の窓口"),
      h("p", { class: "sub" }, "ビザ、税金、労働の個別の話は、公的な窓口と、宿が登録した登録支援機関に聞くように案内します。人材会社は入れないでください。相談の中身は、アプリから外に送りません。"),
      h("label", { class: "field" }, h("span", null, "登録支援機関の名前"), name), h("label", { class: "field" }, h("span", null, "電話"), tel),
      h("label", { class: "field" }, h("span", null, "ページ"), url), h("label", { class: "field" }, h("span", null, "メモ"), note), save,
      h("p", { class: "sub" }, `公的な窓口（${windows.items.length}つ）は設定ファイルにあります。確かめた日：${windows.updated}`)));
}
