// 宿のはじめて帳 外国人スタッフ版。コードでチームに入る → 同意 → 役割ごとの画面。
//   外国人スタッフ（mm）：決まり、学ぶ（教材）、会話、今日（指示とクイズ、今月の調子、時期と面談、気分、相談）
//   日本人スタッフ（ja）：決まり、指示、教材（伝え方のコツもここ）、会話
//   現場リーダー（leader）：今日やること、決まり、指示、教材（スキルマップとOJT）、会話
//   担当者（admin）     ：今日（今日やること、コンディションの人数、スタッフと面談、様子）、決まり、指示、教材、会話、相談、訳の確認
// 外国人スタッフの画面の言葉は、本人が選ぶ（i18n.ts）。
import "./style.css";
import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { auth } from "./fb";
import { SERVER } from "./plan";
import { isOpFree, readTeamFree } from "./freeteam";
import { startOpSync } from "./opSync";
import { testAutoJoin, testBar } from "./testRole";
import { PACK } from "./innPack";
import { S, setRerender, stopTeam, teamLangs, watchTeam, type Role } from "./state";
import { $, h, toast } from "./ui";
import { TABS_JA } from "./common";
import { curLang, setLang, t, type Key } from "./i18n";
import { consentScreen, joinScreen } from "./screens/start";
import { mmRules, mmTalk, mmToday } from "./screens/mm";
import { jaRules, jaTalk } from "./screens/ja";
import { adminCheck, adminConsults, adminTeam } from "./screens/admin";
import { openInstrs, staffInstr } from "./screens/instr";
import { briefAlertCount } from "./screens/brief";
import { changedLessonCount, fixCount } from "./screens/fixes";
import { ruleChanged } from "./lib/fixes";
import { learnScreen } from "./screens/learn";
import { condOpen, leaderToday, staffDue } from "./screens/cond";
import { mmLife, visaAlert } from "./screens/life";
import { openReports } from "./screens/report";
import { finishEmailLink, isEmailLink, operatorView, wantsOperator } from "./screens/operator";

const main = $("#main")!, nav = $("#nav")!;
const TABSET: Record<Role, string[]> = { mm: ["today", "learn", "rules", "talk", "life"], ja: ["rules", "instr", "learn", "talk"], leader: ["today", "rules", "instr", "learn", "talk"], admin: ["team", "rules", "instr", "learn", "talk", ...(SERVER ? ["consults"] : []), "check"] };
const ICON: Record<string, string> = { learn: "📘", life: "🏠", instr: "📣", rules: "📋", talk: "💬", today: "☀", guide: "💡", team: "☀", consults: "✉", check: "✓" };
let lastKey = "", watchedUid = "", composing = false, pending = false, linking = false;
// 外国人スタッフは、まだ「了解」していない指示があれば、開いたときに「今日」（指示）から始める。自分でタブを押したあとは動かさない
let landedFor = "", tappedFor = "", langFor = "";
addEventListener("compositionstart", () => { composing = true; }, true);
addEventListener("compositionend", () => { composing = false; if (pending) { pending = false; render(); } }, true);

async function readClaims(force = false): Promise<void> {
  const u = auth.currentUser; if (!u) return;
  const c = (await u.getIdTokenResult(force)).claims as Record<string, unknown>;
  S.operator = c.role === "operator" || (!SERVER && !u.isAnonymous && (await isOpFree(u.uid)));
  let team = typeof c.gteam === "string" ? c.gteam : "", role = (["mm", "ja", "leader", "admin"].includes(String(c.grole)) ? c.grole : null) as Role | null;
  // 無料の形：チームと役割は、自分の印（glbUsers）と members の文書から読む
  if (!SERVER) ({ team, role } = await readTeamFree(u.uid));
  // テスト用チームで役割を切り替えて開いたとき、まだ入っていなければ、覚えたコードで入る（testRole.ts）
  if (!team && (await testAutoJoin())) return readClaims(true);
  if (team !== S.team || role !== S.role || watchedUid !== S.uid) { watchedUid = S.uid; S.team = team; S.streak = null; S.understood = {}; S.consults = []; S.moods = []; S.instrs = []; S.instrReads = []; S.lessonRes = []; S.ojt = []; S.selfs = []; S.lessonTr = {}; S.conds = []; S.condStats = []; S.priv = null; S.interviews = []; S.accessLogs = []; S.support = null; S.payOk = null; S.reports = []; S.visas = []; S.places = []; S.career = null; S.retired = []; S.teamInfo = null; S.videos = []; S.briefItems = []; S.role = role; S.loaded = false; S.tab = role ? TABSET[role][0] : ""; S.me = null; stopTeam(); if (team && role) watchTeam(); }
  if (!team) S.loaded = true;
  render();
}
export const reloadClaims = () => readClaims(true);

function body(): HTMLElement {
  if (linking || !S.uid || !S.loaded) return h("div", { class: "view" }, h("p", { class: "empty center" }, "…"));
  if (wantsOperator()) return operatorView();
  if (!S.team || !S.role) return joinScreen(reloadClaims);
  if (!S.me?.consentAt) return consentScreen();
  const r = S.role, t = S.tab;
  if (t === "learn") return learnScreen();
  if (r === "mm" && t === "life") return mmLife();
  if (r === "mm") return t === "talk" ? mmTalk() : t === "today" ? mmToday() : mmRules();
  if (r === "leader" && t === "today") return leaderToday();
  if (t === "instr") return staffInstr();
  if (r === "admin" && t === "team") return adminTeam();
  if (r === "admin" && t === "consults") return adminConsults();
  if (r === "admin" && t === "check") return adminCheck();
  return t === "talk" ? jaTalk() : jaRules();
}
function render(): void {
  if (composing) { pending = true; return; }
  if (S.role === "mm" && S.uid && landedFor !== S.uid && tappedFor !== S.uid && S.tab === "rules" && openInstrs().length) { landedFor = S.uid; S.tab = "today"; }
  // 本人の設定（別の端末で選んだ言葉）を、この端末にも合わせる
  if (S.role === "mm" && S.me?.lang && S.me.lang !== curLang()) setLang(S.me.lang, S.me.ruby ?? true);
  // まだ言葉を選んでいない外国人スタッフは、チームの言葉（ミャンマー語など）で開く。「にほんご」は上の帯で選べる（23章1の7の24）
  else if (S.role === "mm" && S.me && !S.me.lang && langFor !== S.uid) { langFor = S.uid; const l = teamLangs()[0]; if (l && l !== curLang()) setLang(l); }
  document.documentElement.lang = S.role === "mm" ? curLang() : "ja";
  const a = document.activeElement as HTMLInputElement | null, fid = a && main.contains(a) && a.id ? a.id : "", val = fid ? a!.value : "";
  // 同じ画面を描き直すときは、開け閉めした「たためるカード」（id つき）をそのままにする。答えを選ぶたびにカードが閉じないように
  const key = [S.uid, S.team, S.role, S.me?.consentAt ? 1 : 0, S.tab, wantsOperator() ? "op" : ""].join("/");
  const folds = key === lastKey ? new Map([...main.querySelectorAll<HTMLDetailsElement>("details[id]")].map((d) => [d.id, d.open] as const)) : null;
  main.textContent = ""; const tb = linking || wantsOperator() ? null : testBar(); if (tb) main.appendChild(tb); main.appendChild(body());
  if (folds) main.querySelectorAll<HTMLDetailsElement>("details[id]").forEach((d) => { const o = folds.get(d.id); if (o !== undefined && d.open !== o) d.open = o; });
  if (fid) { const el = document.getElementById(fid) as HTMLInputElement | null; if (el) { if (!el.value && val) el.value = val; el.focus(); } }
  if (key !== lastKey) { lastKey = key; main.querySelector(".view")?.classList.add("enter"); window.scrollTo(0, 0); }
  const ready = !!(S.role && S.me?.consentAt) && !wantsOperator();
  nav.hidden = !ready; nav.textContent = "";
  if (ready) {
    const tabs = TABSET[S.role!]; nav.style.setProperty("--n", String(tabs.length));
    const badge = (t: string) => t === "learn" ? changedLessonCount() : t === "instr" ? briefAlertCount() : t === "today" && S.role === "mm" ? openInstrs().length + (condOpen() ? 1 : 0) + (visaAlert() ? 1 : 0) : t === "team" ? staffDue().reduce((a, x) => a + x.due.length, 0) + openReports().length + fixCount() : t === "today" && S.role === "leader" ? openReports().length + fixCount() : t === "rules" && S.role === "ja" ? S.questions.filter((q) => !q.answerJa).length + openReports().length : t === "rules" && S.role === "mm" ? S.rules.filter((x) => !S.understood[S.uid]?.[x.id] || ruleChanged(x.chAt, S.understood[S.uid]?.[x.id])).length : t === "consults" ? S.consults.filter((c) => c.status === "new").length : t === "rules" ? S.questions.filter((q) => !q.answerJa).length : 0;
    const MMTAB: Record<string, Key> = { life: "tabLife", learn: "tabLearn", rules: "tabRules", talk: "tabTalk", today: "tabToday" };
    tabs.forEach((k) => { const b = badge(k), mmLab = S.role === "mm" ? t(MMTAB[k]) : null;
      nav.appendChild(h("button", { "data-tab": k, class: S.tab === k ? "on" : "", "aria-current": S.tab === k ? "page" : null, onclick: () => { tappedFor = S.uid; S.tab = k; render(); } },
        h("span", { class: "ic" }, ICON[k]), mmLab && curLang() !== "ja" ? h("span", { class: "l1", lang: curLang() }, mmLab.l) : null,
        h("span", { class: "ja" }, mmLab ? mmLab.ja.replace(/\{[^}]*\}/g, "") : TABS_JA[k]), b ? h("i", { class: "badge" }, String(b)) : null)); });
  }
  // 仕事らしい画面（23章3の2）：いちばん上に宿の名前と「業務用」。仕事中に開いていても、まわりに仕事のアプリだと分かるように
  const top = document.querySelector(".top"); let wk = document.getElementById("workpl");
  const place = ready ? (PACK.inn || S.teamInfo?.name || "").trim() : "";
  if (top && ready) { if (!wk) { wk = h("span", { id: "workpl", class: "workpl" }); const br = top.querySelector(".brand"); if (br) br.after(wk); else top.prepend(wk); } wk.textContent = ""; if (place) wk.appendChild(h("span", { class: "wpname" }, place)); wk.appendChild(h("span", { class: "wptag" }, "業務用")); }
  else wk?.remove();
  if (__DEMO__) void import("../demo/bar").then((m) => m.demoBar());
}
setRerender(render);
startOpSync();
// 運営者のメールのリンクで開いたときは、名前のないログインをせずに、リンクでログインする
if (isEmailLink()) { linking = true; void finishEmailLink().finally(() => { linking = false; void readClaims(true); }); }
addEventListener("hashchange", () => render());
document.addEventListener("glb-test", () => render());
onAuthStateChanged(auth, (u) => {
  if (!u && linking) return;
  if (!u) { void signInAnonymously(auth).catch(() => toast("つながりません。電波を確かめてください。")); return; }
  S.uid = u.uid; void readClaims();
});
render();
