// 前もって作った教材の訳（無料の形では、アプリの中からAIを呼ばないので、これを使う）。どれも人が確かめていない＝未確認。
// 足すときは config/lessonTr/<言葉のコード>.json を置いて、下の BUNDLE に足す。
import type { LessonText } from "./lib/ai";
import en from "../config/lessonTr/en.json";
import my from "../config/lessonTr/my.json";
import { innLessonTr } from "./innPack";

type Entry = LessonText & { ver: number };
const BUNDLE: Record<string, Record<string, unknown>> = { en, my };
export function bundledLessonTr(id: string, lang: string, ver: number): LessonText | null {
  const d = BUNDLE[lang]?.[id] as Entry | undefined;
  return d && typeof d === "object" && d.ver === ver ? d : innLessonTr(id, lang, ver);
}
export const bundledLangs = (): string[] => Object.keys(BUNDLE);
