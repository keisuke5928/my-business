// 訳を頼む。本番ではサーバー（glbAi）、見本版では Claude のアプリの AI。
// 無料の形（config/plan.json の server が false）では、AIを呼ばない：訳はつけず、日本語のまま残す（訳は、その言葉が分かる人が足す）。
import { call } from "./fb";
import type { Easy, Instr, Ja2X, X2Ja } from "./lib/ai";
import { dangerKind } from "./lib/danger";
import { S } from "./state";
import { SERVER } from "./plan";
export const ja2x = (text: string, langs: string[]): Promise<Ja2X> => SERVER ? call("glbAi", { team: S.team, kind: "ja2x", text, langs }) : Promise.resolve({ tr: {} });
export const x2ja = (text: string): Promise<X2Ja> => SERVER ? call("glbAi", { team: S.team, kind: "x2ja", text, langs: [] }) : Promise.resolve({ ja: "", risk: "" });
export const easy = (text: string, langs: string[]): Promise<Easy> => SERVER ? call("glbAi", { team: S.team, kind: "easy", text, langs }) : Promise.resolve({ easy: text, ruby: [], tr: {} });
// 本人の言葉の訳がまだない決まりと言い方を、サーバーが訳して足す
export const fill = (lang: string): Promise<{ filled: number }> => SERVER ? call("glbFill", { team: S.team, lang }) : Promise.resolve({ filled: 0 });
// 指示：やさしい日本語、訳、あいまいな言葉、強い言い方、クイズ。無料の形では、書いたまま送る（危ない話題の印だけ付ける）
export const instr = (text: string, langs: string[], level: string): Promise<Instr> => SERVER ? call("glbAi", { team: S.team, kind: "instr", text, langs, level })
  : Promise.resolve({ easy: text, ruby: [], tr: {}, ambiguous: [], tone: [], flags: dangerKind(text) ? [String(dangerKind(text))] : [], quiz: [] });
