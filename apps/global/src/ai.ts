// 訳を頼む。本番ではサーバー（glbAi）、見本版では Claude のアプリの AI。
import { call } from "./fb";
import type { Easy, Instr, Ja2X, X2Ja } from "./lib/ai";
import { S } from "./state";
export const ja2x = (text: string, langs: string[]): Promise<Ja2X> => call("glbAi", { team: S.team, kind: "ja2x", text, langs });
export const x2ja = (text: string): Promise<X2Ja> => call("glbAi", { team: S.team, kind: "x2ja", text, langs: [] });
export const easy = (text: string, langs: string[]): Promise<Easy> => call("glbAi", { team: S.team, kind: "easy", text, langs });
// 本人の言葉の訳がまだない決まりと言い方を、サーバーが訳して足す
export const fill = (lang: string): Promise<{ filled: number }> => call("glbFill", { team: S.team, lang });
// 指示：やさしい日本語、訳、あいまいな言葉、強い言い方、クイズ
export const instr = (text: string, langs: string[], level: string): Promise<Instr> => call("glbAi", { team: S.team, kind: "instr", text, langs, level });
