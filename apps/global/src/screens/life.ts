// P0-4：生活のタブ（外国人スタッフ）と、その設定（担当者）。
//   給与明細ガイド：AIは使わない。人が確かめた言葉の説明だけ。金額は計算しない。明細の写真や金額は保存しない。
//   住民税：始まる時期の見込みだけ（入社日から）。金額は出さない。
//   くわしい相談：宿が登録した登録支援機関と、公的な窓口。相談の中身は外に送らない。
import { deleteDoc, setDoc } from "firebase/firestore";
import { S, ref, rerender } from "../state";
import { h, toast } from "../ui";
import { busy, notChecked, toastBi } from "../common";
import { bi, curLang, t, textBi, rb, type Bi } from "../i18n";
import { jstDay } from "../lib/team";
import { daysUntil, isDate, taxNoticeOn, taxStartYear } from "../lib/program";
import rem from "../../config/reminders.json";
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
    visaForm(), windowList());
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
  return h("div", { id: "lifeset" },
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
