// 訳を頼む。本番ではサーバー（glbAi）、見本版では Claude のアプリの AI。
import { call } from "./fb";
import type { AiKind, Easy, Ja2My, My2Ja } from "./lib/ai";
import { S } from "./state";
export async function ai(kind: "ja2my", text: string): Promise<Ja2My>;
export async function ai(kind: "my2ja", text: string): Promise<My2Ja>;
export async function ai(kind: "easy", text: string): Promise<Easy>;
export async function ai(kind: AiKind, text: string): Promise<unknown> { return call("glbAi", { team: S.team, kind, text }); }
