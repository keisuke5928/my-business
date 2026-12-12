// 指示のあて先（23章1の7の15）。「外国人スタッフ全員」か、1人か、何人か選ぶ。画面に関係のない決まりだけ（試験で確かめる）。
export const TO_MAX = 50;
export interface ToSel { all: boolean; ids: string[] }
// 選んだあて先を、保存する形にする。だれも選んでいないときは null（送れない）
export function toFields(sel: ToSel, members: string[]): { to: string; toList?: string[] } | null {
  if (sel.all) return { to: "all" };
  const ids = [...new Set(sel.ids)].filter((u) => members.includes(u)).slice(0, TO_MAX);
  if (!ids.length) return null;
  return ids.length === 1 ? { to: ids[0] } : { to: "list", toList: ids };
}
// 1人を押したとき。全員の印は外す（全員と1人ずつは一緒に選ばない）
export function toggleOne(sel: ToSel, uid: string): ToSel {
  const ids = sel.ids.includes(uid) ? sel.ids.filter((u) => u !== uid) : [...sel.ids, uid];
  return { all: false, ids };
}
export const toggleAll = (sel: ToSel): ToSel => (sel.all ? { all: false, ids: [] } : { all: true, ids: [] });
