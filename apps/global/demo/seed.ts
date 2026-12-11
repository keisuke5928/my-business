// 見本版のチーム。はじめて開いたときに、この端末の中に作る。決まりや言い方は入れない（スタッフが作っていくため）。
import { store } from "../../note/demo/store";
export const TEAM = "demo";
export const PEOPLE = [
  { uid: "demo-mm", role: "mm", label: "外国人A" },
  { uid: "demo-mm2", role: "mm", label: "外国人B" },
  { uid: "demo-ja", role: "ja", label: "日本人" },
  { uid: "demo-leader", role: "leader", label: "リーダー" },
  { uid: "demo-admin", role: "admin", label: "担当者" },
] as const;
export function seed(): void {
  if (!store.get(`teams/${TEAM}`)) {
    store.set(`teams/${TEAM}`, { name: "見本のチーム", createdAt: Date.now() });
    store.set(`_codes/${TEAM}`, { mm: "MYAN-2345", ja: "NIHO-6789", leader: "RIDA-3456", admin: "TANT-4567" });
  }
  // 地域生活ガイドの見本（P1-7）。名前は架空
  if (!store.get(`teams/${TEAM}/places/demo-p1`)) {
    store.set(`teams/${TEAM}/places/demo-p1`, { kind: "hospital", name: "見本クリニック（架空）", tel: "0000-00-0000", hours: "9:00〜12:00、14:00〜17:00（日曜休み）", note: "宿から歩いて10分。", url: "", by: "demo-admin", at: Date.now() });
    store.set(`teams/${TEAM}/places/demo-p2`, { kind: "city", name: "見本市役所（架空）", tel: "", hours: "8:30〜17:15（土日休み）", note: "住所の届け出、住民税の相談。", url: "", by: "demo-admin", at: Date.now() });
    store.set(`teams/${TEAM}/places/demo-p3`, { kind: "shop", name: "見本スーパー（架空）", tel: "", hours: "9:00〜21:00", note: "", url: "", by: "demo-admin", at: Date.now() });
  }
  // 前の見本版で作った端末にも、足りない人を足す
  for (const p of PEOPLE) if (!store.get(`_claims/${p.uid}`)) { store.set(`_claims/${p.uid}`, { gteam: TEAM, grole: p.role }); store.set(`teams/${TEAM}/members/${p.uid}`, { role: p.role, nick: "", joinedAt: Date.now() }); }
  // 見本版の3分の流れ（指示を入れる→母語で出る→理解度が見える）を短くするため、日本の側の人は「はじめる前に」を済ませておく。
  // 外国人スタッフは、その場で言葉を選んで同意するところから見せる（ここが「母語で出る」の入口）
  for (const p of PEOPLE) { const m = store.get(`teams/${TEAM}/members/${p.uid}`); if (p.role !== "mm" && m && !m.consentAt) store.update(`teams/${TEAM}/members/${p.uid}`, { consentAt: Date.now() }); }
  // 入社90日・1年目の流れが見えるように、見本の外国人スタッフに入社日を入れておく（Aは35日目、Bは300日目）
  const ago = (n: number) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  for (const [uid, n] of [["demo-mm", 35], ["demo-mm2", 300]] as const) { const m = store.get(`teams/${TEAM}/members/${uid}`); if (m && !m.startDate) store.update(`teams/${TEAM}/members/${uid}`, { startDate: ago(n) }); }
  // 見本：外国人Bの教材の確かめ（リーダーと担当者の「教えるところ」に出る）。外国人Aはまだ（自分で試せる）
  const lr = (l: string, cat: string, correct: number) => { const p = `teams/${TEAM}/lessonResults/${l}_demo-mm2`; if (!store.get(p)) store.set(p, { uid: "demo-mm2", lesson: l, correct, total: 2, at: Date.now() - 86400000, lang: "my", cat }); };
  lr("l01", "ok", 2); lr("l02", "ok", 2); lr("l03", "lang", 2); lr("l04", "work", 1); lr("l05", "ok", 2);
  // 見本：今日の指示書（23章1）。外国人Bは「分からない」を押している（担当者とリーダーの画面の上に知らせが出る）。外国人Aは自分で答えて試せる
  if (!store.get(`teams/${TEAM}/instructions/demo-b1`)) {
    const d = new Date(Date.now() + 2 * 3600000), pad = (n: number) => String(n).padStart(2, "0");
    const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time = `${pad(d.getHours())}:00`, hm = time.replace(/^0(\d)/, "$1");
    store.set(`teams/${TEAM}/instructions/demo-b1`, { ja: `${hm} 大浴場 お風呂の掃除`, easy: `${hm}　大浴場{だいよくじょう}　お風呂{ふろ}の 掃除{そうじ}`, level: "N4", tr: { my: { text: `${hm} · အများသုံး ရေချိုးကန် · ရေချိုးကန်ကို သန့်ရှင်းရေးလုပ်ရန်`, back: "" }, en: { text: `${hm} · Large bath · Clean the baths`, back: "" } }, quiz: [], danger: "", to: "all", by: "demo-admin", at: Date.now(), brief: { task: "bath", place: "大浴場{だいよくじょう}", time, day } });
    store.set(`teams/${TEAM}/instrReads/demo-b1_demo-mm2`, { instr: "demo-b1", uid: "demo-mm2", sender: "demo-admin", seenAt: Date.now(), unsureAt: Date.now() });
  }
  // 見本：みんなで育てるマニュアル（23章2）。外国人Bが出した直しが、リーダーと担当者の画面に1件届いている。掃除の教材には「この宿のやり方」が1つ入っている
  if (!store.get(`teams/${TEAM}/fixes/demo-f1`)) {
    store.set(`teams/${TEAM}/fixes/demo-f1`, { target: "lesson:l07", step: 1, kind: "unclear", text: "しきぶとんの むきが わかりません。あたまは どっちですか。", by: "demo-mm2", at: Date.now() - 3600000, status: "new" });
    store.set(`teams/${TEAM}/ways/demo-w1`, { lesson: "l09", step: 1, text: "ごみは 部屋{へや}の 外{そと}の ワゴンに 入{い}れる。", by: "demo-leader", at: Date.now() - 86400000 });
  }

}
