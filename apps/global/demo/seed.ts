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
  // 入社90日・1年目の流れが見えるように、見本の外国人スタッフに入社日を入れておく（Aは35日目、Bは300日目）
  const ago = (n: number) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  for (const [uid, n] of [["demo-mm", 35], ["demo-mm2", 300]] as const) { const m = store.get(`teams/${TEAM}/members/${uid}`); if (m && !m.startDate) store.update(`teams/${TEAM}/members/${uid}`, { startDate: ago(n) }); }
}
