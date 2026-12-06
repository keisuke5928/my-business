// 見本版だけの帯：人の切りかえ、AIの状態、最初に戻す。
import { h, toast } from "../src/ui";
import { store } from "../../note/demo/store";
import { demoSwitch, getAuth } from "./auth";
import { PEOPLE } from "./seed";
import { aiMode } from "./functions";
addEventListener("glb-ai-mode", () => demoBar());
let sure = false;
export function demoBar(): void {
  const top = document.querySelector(".top")!;
  let bar = document.getElementById("demobar");
  if (!bar) { bar = h("div", { id: "demobar", class: "demobar" }); top.appendChild(bar); }
  const cur = getAuth().currentUser?.uid;
  bar.textContent = "";
  bar.append(h("span", null, `見本版：データはこの端末の中だけ。AI：${aiMode === "claude" ? "Claude" : aiMode === "fake" ? "見本の訳（例の言い方だけ訳せます）" : "確かめています"}`),
    h("div", { class: "roles" }, PEOPLE.map((p) => h("button", { class: cur === p.uid ? "on" : "", "data-who": p.uid, onclick: () => { if (cur !== p.uid) demoSwitch(p.uid); } }, p.label))),
    h("button", { class: "link", id: "demoreset", onclick: () => { if (!sure) { sure = true; toast("もう一度押すと、見本のデータを消して最初に戻します"); return; } store.reset(); location.reload(); } }, "最初に戻す"));
}
