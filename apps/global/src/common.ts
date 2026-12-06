// みんなが使う部品。ミャンマー語と日本語の2つの言葉で出す、見せる画面、日本語の音。
import { addDoc } from "firebase/firestore";
import text from "../config/text.json";
import { S, col } from "./state";
import { h, sheet, toast } from "./ui";

export type Bi = { my: string; ja: string };
export const M = text.mm as unknown as Record<string, Bi> & { consent: Bi[]; moods: Bi[] };
export const J = text.ja;
export const TABS = text.tabs as Record<string, Bi>;
// ミャンマー語を大きく、日本語を小さく
export const bi = (x: Bi, cls = ""): HTMLElement => h("span", { class: `bi ${cls}` }, x.my ? h("span", { class: "my", lang: "my" }, x.my) : null, h("span", { class: "ja" }, x.ja));
export const btnBi = (x: Bi, props: Record<string, unknown>): HTMLElement => h("button", props, h("span", { class: "my", lang: "my" }, x.my), h("span", { class: "ja" }, x.ja));
export const notChecked = (): HTMLElement => h("span", { class: "tag warn" }, h("span", { lang: "my", class: "my" }, M.notChecked.my), " ", M.notChecked.ja);
export const toastBi = (x: Bi): void => toast(`${x.my}（${x.ja}）`);

// 日本語を、スマホの日本語の声で読む（ミャンマー語の声は、ないスマホが多いので使わない）
export function speakJa(t: string): void {
  try { const u = new SpeechSynthesisUtterance(t); u.lang = "ja-JP"; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); }
  catch (e) { toast("このスマホでは、音を出せません"); }
}
// 相手に見せる画面。big が大きく出る
export function showSheet(big: string, bigLang: "ja" | "my", small: string): void {
  const ja = bigLang === "ja" ? big : small;
  sheet((close) => h("div", { class: "show", id: "showsheet" },
    h("p", { class: `big ${bigLang === "my" ? "my" : ""}`, lang: bigLang }, big),
    small ? h("p", { class: `small ${bigLang === "my" ? "" : "my"}`, lang: bigLang === "my" ? "ja" : "my" }, small) : null,
    h("div", { class: "row" }, btnBi(M.play, { class: "btn ghost", id: "play", onclick: () => speakJa(ja) }), btnBi(M.close, { class: "btn", onclick: close }))));
}
// 訳がわかりにくいと知らせる（担当者の「訳の確認」に届く）
export async function flagUnclear(kind: "rule" | "phrase", target: string): Promise<void> {
  try { await addDoc(col("flags"), { kind, target, by: S.uid, at: Date.now() }); toastBi(M.unclearSent); } catch (e) { toast("送れませんでした"); }
}
export const today = (): string => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
export const busy = (b: HTMLButtonElement, on: boolean): void => { b.disabled = on; b.classList.toggle("busy", on); };
