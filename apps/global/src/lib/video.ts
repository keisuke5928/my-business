// 手本の動画（23章の機能候補⑤、2026年12月12日）。お金をかけない形：先輩・リーダーがスマホで撮った動画を YouTube の「限定公開」に上げ、
// そのURLを教材の手順に貼る。アプリには動画を置かない（Firebase Storage と支払い登録を使わない）。持つのは動画のID（11文字）だけ。
// youtube.com と youtu.be 以外のURLは受けない。見せるときは youtube-nocookie.com で、押したときだけ読み込む。
export const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be", "www.youtu.be"]);

// URL から動画のIDを取り出す。合わないときは null
export function ytId(input: string): string | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch (e) { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase(); if (!HOSTS.has(host)) return null;
  let id = "";
  if (host.endsWith("youtu.be")) id = u.pathname.split("/")[1] || "";
  else if (u.pathname === "/watch") id = u.searchParams.get("v") || "";
  else { const m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([^/]+)/); id = m ? m[1] : ""; }
  return YT_ID.test(id) ? id : null;
}
export const embedUrl = (id: string): string => `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`;
export const videoKey = (lesson: string, step: number): string => `${lesson}_${step}`;
export interface Video { id: string; lesson: string; step: number; yt: string; by: string; at: number; }
export const videoOf = (vs: Video[], lesson: string, step: number): Video | undefined =>
  vs.find((v) => v.lesson === lesson && v.step === step && YT_ID.test(v.yt));
