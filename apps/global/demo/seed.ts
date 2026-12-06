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
  // 前の見本版で作った端末にも、足りない人を足す
  for (const p of PEOPLE) if (!store.get(`_claims/${p.uid}`)) { store.set(`_claims/${p.uid}`, { gteam: TEAM, grole: p.role }); store.set(`teams/${TEAM}/members/${p.uid}`, { role: p.role, nick: "", joinedAt: Date.now() }); }
}
