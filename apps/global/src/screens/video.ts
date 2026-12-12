// 手本の動画（23章の機能候補⑤）。動画は YouTube の限定公開に置き、アプリは動画のIDだけを持つ（lib/video.ts）。
// 貼る・外すのはリーダーと担当者。見るのはチームの人。動画は「手本の動画」を押したときだけ読み込む（通信量を使いすぎないため）。
import { deleteDoc, setDoc } from "firebase/firestore";
import { S, ref } from "../state";
import { h, sheet, toast, tip } from "../ui";
import { busy } from "../common";
import { bi, plain, t } from "../i18n";
import type { LessonSrc } from "../lib/ai";
import { embedUrl, videoKey, videoOf, ytId } from "../lib/video";
import { canApply } from "../lib/fixes";

const lead = () => S.role === "leader" || S.role === "admin";

// 手順の下の「▶ 手本の動画」。開いたときに YouTube の再生画面を入れる
export function stepVideo(lesson: string, step: number): HTMLElement | null {
  const v = videoOf(S.videos, lesson, step); if (!v) return null;
  const box = h("div", { class: "vidbox" });
  const d = h("details", { class: "vid", "data-video": v.id }, h("summary", null, "▶ ", S.role === "mm" ? bi(t("stepVideo")) : plain(t("stepVideo").ja)), box) as HTMLDetailsElement;
  d.addEventListener("toggle", () => {
    if (d.open && !box.firstChild) box.append(h("iframe", { src: embedUrl(v.yt), title: plain(t("stepVideo").ja), loading: "lazy", allow: "encrypted-media; picture-in-picture; fullscreen", allowfullscreen: "", referrerpolicy: "strict-origin-when-cross-origin" }));
    if (!d.open) box.replaceChildren();
  });
  return d;
}

// リーダーと担当者：手順を選んで、YouTube の URL を貼る（同じ手順にもう貼ってあれば入れかえ）
export function videoAddSheet(l: LessonSrc): void {
  sheet((close) => {
    const where = h("select", { id: "vidstep" }, l.steps.map((s, i) => h("option", { value: String(i) }, `手順${i + 1}：${plain(s).slice(0, 30)}${videoOf(S.videos, l.id, i) ? "（動画あり）" : ""}`))) as HTMLSelectElement;
    const url = h("input", { id: "vidurl", type: "url", inputmode: "url", autocomplete: "off", placeholder: "https://youtu.be/..." }) as HTMLInputElement;
    const bad = h("p", { class: "warnbox", hidden: true }, "YouTube の動画のURL（youtube.com か youtu.be）を貼ってください。");
    const save = h("button", { class: "btn wide", id: "vidsave", onclick: async () => {
      const id = ytId(url.value); if (!id) { bad.hidden = false; url.focus(); return; }
      const step = Number(where.value);
      busy(save, true);
      try { await setDoc(ref(`videos/${videoKey(l.id, step)}`), { lesson: l.id, step, yt: id, by: S.uid, at: Date.now() }); toast("貼りました。手順の下に「手本の動画」が出ます"); close(); }
      catch (e) { toast("保存できませんでした"); busy(save, false); }
    } }, "貼る") as HTMLButtonElement;
    return h("div", { id: "vidsheet" }, h("h2", null, `手本の動画を貼る：${plain(l.title)}`),
      h("ol", { class: "steps" }, h("li", null, "スマホで手本を撮る"), h("li", null, "YouTube に「限定公開」で上げる"), h("li", null, "共有のURLを、ここに貼る")),
      where, url, bad,
      h("p", { class: "warnbox" }, "限定公開は、URLを知っている人ならだれでも見られます。お客様や、ほかのスタッフの顔、部屋番号が映らないように撮ってください。"),
      save);
  });
}

// 教材の手順の下に出す、リーダーと担当者のボタンと、貼ってある動画の一覧（外せる）
export function videoTools(l: LessonSrc): HTMLElement | null {
  // アレルギーの教材（l05）は担当者だけ（宿のやり方と同じ）
  if (!lead() || !canApply(S.role, `lesson:${l.id}`, [])) return null;
  const mine = S.videos.filter((v) => v.lesson === l.id && l.steps[v.step]).sort((a, b) => a.step - b.step);
  return h("div", { class: "vidtools", id: "vidtools" },
    h("div", { class: "row wrap" }, h("button", { class: "btn ghost", id: "vidadd", onclick: () => videoAddSheet(l) }, "🎬 手本の動画を貼る"),
      tip("お金はかかりません。動画は YouTube の限定公開に置き、アプリにはURLだけを入れます。")),
    mine.length ? h("ul", { class: "plain small" }, mine.map((v) => h("li", null, `手順${v.step + 1}に動画あり　`,
      h("button", { class: "link small", "data-vidoff": v.id, onclick: async () => {
        if (!confirm(`手順${v.step + 1}の動画を外しますか？（YouTube の動画は消えません）`)) return;
        try { await deleteDoc(ref(`videos/${v.id}`)); toast("外しました"); } catch (e) { toast("保存できませんでした"); }
      } }, "外す")))) : null);
}
