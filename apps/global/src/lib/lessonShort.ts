// スキルマップのマスに出す、教材の短い名前（23章1の7の24）。決まった教材は下の名前、宿の教材は名前の頭を短く切る
const SHORT: Record<string, string> = { l01: "あいさつ", l02: "館内案内", l03: "チェックイン", l04: "お茶・和室", l05: "配膳", l06: "朝食会場", l07: "布団", l08: "大浴場", l09: "部屋掃除", l10: "電話・報告" };
export function lessonShort(id: string, title: string): string {
  if (SHORT[id]) return SHORT[id];
  const p = title.replace(/\{[^}]*\}/g, "").split(/[\s、（(]/).filter(Boolean)[0] || "";
  return p.length > 6 ? p.slice(0, 6) : p;
}
