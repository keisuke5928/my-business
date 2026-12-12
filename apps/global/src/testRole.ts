// テスト用チーム（teams/{t} の test が true）だけで、画面の上に「役割を切り替える（テスト用）」を出す（仕様23章1の7の23）。
//   1. 担当者が最初に開いたとき、役割ごとのコードをこの端末に覚える（担当者はもともとコードを読める）
//   2. 役割を押すと ?as=役割 で開き直す。役割ごとに別の名前のないログインがこの端末に残るので、2回目からは入り直さない
//   3. その役割でまだ入っていなければ、覚えたコードで入る（ふつうにコードを入れたのと同じ。決まりは変えない）
// 本番のチーム（test がない）には出ない。外国人スタッフの役は、この端末で1人分だけ使う（お試しの3人の枠を1つ使う）。
import { call, auth } from "./fb";
import { SERVER } from "./plan";
import { codesFree, joinFree } from "./freeteam";
import { asHere, parseSaved, savedHere, switchHref, TEST_KEY, type TestSaved } from "./lib/testRole";
import { ROLES } from "./lib/team";
import { S, type Role } from "./state";
import { h } from "./ui";

const LABEL: Record<Role, string> = { admin: "担当者", leader: "現場リーダー", ja: "日本人スタッフ", mm: "外国人スタッフ" };
const ORDER: Role[] = ["admin", "leader", "ja", "mm"];
let saving = false, tried = false, savedFor = "";

export const testSaved = savedHere, testAs = asHere;

// ?as=役割 で開いて、まだどのチームにも入っていないとき、覚えたコードで入る（1回だけ試す）。入れたら true
export async function testAutoJoin(): Promise<boolean> {
  const as = testAs(), s = testSaved();
  if (!as || !s || tried) return false;
  tried = true;
  try {
    if (SERVER) { await call("glbJoin", { code: s.codes[as] }); await auth.currentUser?.getIdToken(true); }
    else await joinFree(S.uid, s.codes[as]);
    return true;
  } catch (e) { return false; }
}

// 担当者の端末で、テスト用チームのコードを覚える。開くたびに1回読み直す（コードを作り直したときも合わせるため）
async function saveCodes(): Promise<void> {
  if (saving || testAs() || savedFor === S.team) return;
  saving = true; savedFor = S.team;
  try {
    const c = SERVER ? await call<unknown, Record<string, string>>("glbCodes", { team: S.team, renew: false }) : await codesFree(S.team, false);
    const v: TestSaved = { team: S.team, home: S.role!, codes: Object.fromEntries(ROLES.map((r) => [r, c[r]])) as Record<Role, string> };
    if (parseSaved(JSON.stringify(v))) localStorage.setItem(TEST_KEY, JSON.stringify(v));
  } catch (e) { /* 読めなければ切り替えを出さない */ }
  finally { saving = false; }
}

// 画面の上の帯。テスト用チームでなければ何も出さない
export function testBar(): HTMLElement | null {
  const s = testSaved(), as = testAs();
  const isTest = S.teamInfo?.test === true && !!S.team;
  if (isTest && S.role === "admin" && !as && savedFor !== S.team) void saveCodes().then(() => { if (testSaved()) document.dispatchEvent(new Event("glb-test")); });
  if (!s || !(as || (isTest && s.team === S.team))) return null;
  const cur: Role = as || s.home;
  return h("div", { class: "testbar", id: "testbar" },
    h("span", { class: "lab" }, "テスト用：役割を切り替える"),
    h("div", { class: "roles" }, ORDER.map((r) => h("a", { href: switchHref(location.href, r, s), class: r === cur ? "on" : "", "data-as": r, "aria-current": r === cur ? "page" : null }, LABEL[r]))));
}
