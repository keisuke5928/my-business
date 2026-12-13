// みんなが使う部品。見せる画面、日本語の音、訳がわかりにくいの知らせ。
import { addDoc } from "firebase/firestore";
import text from "../config/text.json";
import { S, col } from "./state";
import { h, sheet, toast } from "./ui";
import { btnBi, curLang, t, textBi, type Bi } from "./i18n";

export const J = text.ja;
export const TABS_JA = text.tabs as Record<string, string>;
// 「訳はまだ確かめていません」の札は担当者だけに出す（外国人スタッフを不安にさせないため。訳の確認は担当者の仕事。23章1の7の24）
export const notChecked = (): HTMLElement | null => (S.role === "admin" ? h("span", { class: "tag warn" }, textBi(t("notChecked"))) : null);
export const toastBi = (x: Bi): void => toast(textBi(x));

// 日本語を、スマホの日本語の声で読む
export function speakJa(s: string): void {
  try { const u = new SpeechSynthesisUtterance(s); u.lang = "ja-JP"; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  catch (e) { toast("このスマホでは、音を出せません"); }
}
// 相手に見せる画面。big が大きく出る。lang は big の言葉
export function showSheet(big: string, bigLang: string, small: string, smallLang: string): void {
  const ja = bigLang === "ja" ? big : smallLang === "ja" ? small : "";
  sheet((close) => h("div", { class: "show", id: "showsheet" },
    h("p", { class: "big", lang: bigLang }, big),
    small ? h("p", { class: "small", lang: smallLang }, small) : null,
    h("div", { class: "row" }, ja ? btnBi(t("play"), { class: "btn ghost", id: "play", onclick: () => speakJa(ja) }) : null, btnBi(t("close"), { class: "btn", onclick: close }))));
}
// 訳がわかりにくいと知らせる（担当者の「訳の確認」に届く）
export async function flagUnclear(kind: "rule" | "phrase", target: string): Promise<void> {
  try { await addDoc(col("flags"), { kind, target, lang: curLang(), by: S.uid, at: Date.now() }); toastBi(t("unclearSent")); } catch (e) { toast("送れませんでした"); }
}
export const busy = (b: HTMLButtonElement, on: boolean): void => { b.disabled = on; b.classList.toggle("busy", on); };
