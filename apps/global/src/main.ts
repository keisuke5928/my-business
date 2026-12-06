// 宿のはじめて帳 外国人スタッフ版。コードでチームに入る → 同意 → 役割ごとの画面。
//   外国人スタッフ（mm）：決まり、会話、今日
//   日本人スタッフ（ja）：決まり、会話、コツ
//   担当者（admin）     ：様子、決まり、会話、相談、訳の確認
import "./style.css";
import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { auth, call } from "./fb";
import { S, setRerender, stopTeam, watchTeam, type Role } from "./state";
import { $, h, toast } from "./ui";
import { TABS, M } from "./common";
import { consentScreen, joinScreen } from "./screens/start";
import { mmRules, mmTalk, mmToday } from "./screens/mm";
import { jaGuide, jaRules, jaTalk } from "./screens/ja";
import { adminCheck, adminConsults, adminTeam } from "./screens/admin";

const main = $("#main")!, nav = $("#nav")!;
const TABSET: Record<Role, string[]> = { mm: ["rules", "talk", "today"], ja: ["rules", "talk", "guide"], admin: ["team", "rules", "talk", "consults", "check"] };
const ICON: Record<string, string> = { rules: "📋", talk: "💬", today: "☀", guide: "💡", team: "👥", consults: "✉", check: "✓" };
let lastKey = "", watchedUid = "", composing = false, pending = false;
addEventListener("compositionstart", () => { composing = true; }, true);
addEventListener("compositionend", () => { composing = false; if (pending) { pending = false; render(); } }, true);

async function readClaims(force = false): Promise<void> {
  const u = auth.currentUser; if (!u) return;
  const c = (await u.getIdTokenResult(force)).claims as Record<string, unknown>;
  S.operator = c.role === "operator";
  const team = typeof c.gteam === "string" ? c.gteam : "", role = (["mm", "ja", "admin"].includes(String(c.grole)) ? c.grole : null) as Role | null;
  if (team !== S.team || role !== S.role || watchedUid !== S.uid) { watchedUid = S.uid; S.team = team; S.streak = null; S.understood = {}; S.consults = []; S.moods = []; S.role = role; S.loaded = false; S.tab = role ? TABSET[role][0] : ""; S.me = null; stopTeam(); if (team && role) watchTeam(); }
  if (!team) S.loaded = true;
  render();
}
export const reloadClaims = () => readClaims(true);

function operatorScreen(): HTMLElement {
  const name = h("input", { id: "tname", maxlength: "40", placeholder: "チームの名前（例：〇〇旅館 客室係）" });
  const out = h("div");
  return h("div", { class: "view narrow" }, h("h1", null, "チームを作る（運営者）"), name,
    h("button", { class: "btn wide", onclick: async () => {
      if (name.value.trim().length < 2) return;
      try { const r = await call<unknown, { team: string; codes: Record<string, string> }>("glbTeamCreate", { name: name.value.trim() }); out.textContent = "";
        out.append(h("ol", { class: "plain" }, h("li", null, "担当者のコード：", h("code", null, r.codes.admin)), h("li", null, "日本人スタッフ：", h("code", null, r.codes.ja)), h("li", null, "外国人スタッフ：", h("code", null, r.codes.mm)))); }
      catch (e) { toast("作れませんでした"); }
    } }, "作る"), out);
}
function body(): HTMLElement {
  if (!S.uid || !S.loaded) return h("div", { class: "view" }, h("p", { class: "empty center" }, "…"));
  if (!S.team || !S.role) return S.operator && !__DEMO__ ? h("div", null, operatorScreen(), joinScreen(reloadClaims)) : joinScreen(reloadClaims);
  if (!S.me?.consentAt) return consentScreen();
  const r = S.role, t = S.tab;
  if (r === "mm") return t === "talk" ? mmTalk() : t === "today" ? mmToday() : mmRules();
  if (r === "admin" && t === "team") return adminTeam();
  if (r === "admin" && t === "consults") return adminConsults();
  if (r === "admin" && t === "check") return adminCheck();
  return t === "talk" ? jaTalk() : t === "guide" ? jaGuide() : jaRules();
}
function render(): void {
  if (composing) { pending = true; return; }
  document.documentElement.lang = S.role === "mm" ? "my" : "ja";
  const a = document.activeElement as HTMLInputElement | null, fid = a && main.contains(a) && a.id ? a.id : "", val = fid ? a!.value : "";
  main.textContent = ""; main.appendChild(body());
  if (fid) { const el = document.getElementById(fid) as HTMLInputElement | null; if (el) { if (!el.value && val) el.value = val; el.focus(); } }
  const key = [S.uid, S.team, S.role, S.me?.consentAt ? 1 : 0, S.tab].join("/");
  if (key !== lastKey) { lastKey = key; main.querySelector(".view")?.classList.add("enter"); window.scrollTo(0, 0); }
  const ready = !!(S.role && S.me?.consentAt);
  nav.hidden = !ready; nav.textContent = "";
  if (ready) {
    const tabs = TABSET[S.role!]; nav.style.setProperty("--n", String(tabs.length));
    const badge = (t: string) => t === "rules" && S.role === "mm" ? S.rules.filter((x) => !S.understood[S.uid]?.[x.id]).length : t === "consults" ? S.consults.filter((c) => c.status === "new").length : t === "rules" ? S.questions.filter((q) => !q.answerJa).length : 0;
    tabs.forEach((t) => { const b = badge(t), lab = TABS[t];
      nav.appendChild(h("button", { "data-tab": t, class: S.tab === t ? "on" : "", "aria-current": S.tab === t ? "page" : null, onclick: () => { S.tab = t; render(); } },
        h("span", { class: "ic" }, ICON[t]), S.role === "mm" && lab.my ? h("span", { class: "my", lang: "my" }, lab.my) : null, h("span", { class: "ja" }, lab.ja), b ? h("i", { class: "badge" }, String(b)) : null)); });
  }
  if (__DEMO__) void import("../demo/bar").then((m) => m.demoBar());
}
setRerender(render);
onAuthStateChanged(auth, (u) => {
  if (!u) { void signInAnonymously(auth).catch(() => toast("つながりません。電波を確かめてください。")); return; }
  S.uid = u.uid; void readClaims();
});
render();
void M;
