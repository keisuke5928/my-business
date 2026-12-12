// 今日の指示書（23章1）。女将や担当者が、時間・場所・仕事をひな形から選んで送る。足りないときだけ日本語を書き足す。
// 外国人スタッフは「何時・どこで・何を」を答えてから「了解」を押す（決まりは lib/brief.ts）。
// 知らせ（「分からない」と、30分前に了解がない人）は、アプリを開いているあいだ画面の上に出す（無料）。
// 閉じたスマホに通知を送るにはサーバーと支払いの登録が要るので、まだ作らない（23章1の6の6）。
import { addDoc, setDoc } from "firebase/firestore";
import cfg from "../../config/brief.json";
import { S, col, ref, mmMembers, readOf, recipientsOf, rerender, teamLangs, type Instruction, type InstrRead } from "../state";
import { toFields, type ToSel } from "../lib/to";
import { toPicker, whoOf } from "./toPicker";
import { h, toast, tip } from "../ui";
import { busy, notChecked, speakJa, toastBi } from "../common";
import { bi, btnBi, curLang, plain, rb, t } from "../i18n";
import { cleanBrief, lateWarn, tasksForPlace, type Brief } from "../lib/brief";
import { dangerKind } from "../lib/danger";

const TASKS = new Map(cfg.tasks.map((x) => [x.id, x]));
const TASK_IDS = cfg.tasks.map((x) => x.id);
const trOfMap = (m: Record<string, string> | undefined, lang: string) => (m as Record<string, string> | undefined)?.[lang] || "";
export const taskJa = (id: string): string => TASKS.get(id)?.ja || id;
const taskTr = (id: string, lang: string) => trOfMap(TASKS.get(id)?.tr, lang);
const placeTr = (ja: string, lang: string) => trOfMap(cfg.places.find((p) => p.ja === ja)?.tr, lang);
export const teamPlaces = (): string[] => S.briefSet?.places || [];
// 宿が足した場所を先に、そのあとにどの宿にもある場所
export const allPlaces = (): string[] => [...new Set([...teamPlaces(), ...cfg.places.map((p) => p.ja)])];
const always = (): string[] => S.briefSet?.always || [];
const pad = (n: number) => String(n).padStart(2, "0");
export const localDay = (offset = 0): string => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const hm = (s: string): string => s.replace(/^0(\d)/, "$1");
const dayJa = (day: string): string => (day === localDay() ? "今日" : day === localDay(1) ? "明日" : `${Number(day.slice(5, 7))}月${Number(day.slice(8))}日`);
export const briefLine = (b: Brief): string => `${dayJa(b.day)} ${hm(b.time)}　${plain(b.place)}　${plain(taskJa(b.task))}`;
const TIMES = Array.from({ length: 38 }, (_, i) => `${pad(5 + Math.floor(i / 2))}:${i % 2 ? "30" : "00"}`);
const who = whoOf;
const recipients = (x: Instruction) => recipientsOf(x);
export const tasksAt = (place: string): string[] => tasksForPlace(place, cfg.places, TASK_IDS);
const atJa = (ms: number) => { const d = new Date(ms); return `${d.getHours()}:${pad(d.getMinutes())}`; };

// ---------- 日本の側：ひな形で送る ----------
const draft: { uid: string; day: number; time: string; place: string; task: string; extra: string; to: ToSel; busy: boolean } = { uid: "", day: 0, time: "09:00", place: "", task: "", extra: "", to: { all: true, ids: [] }, busy: false };
export function briefForm(): HTMLElement {
  if (draft.uid !== S.uid) Object.assign(draft, { uid: S.uid, day: 0, time: "09:00", place: "", task: "", extra: "", to: { all: true, ids: [] }, busy: false });
  const places = allPlaces(), ms = mmMembers();
  if (!places.includes(draft.place)) draft.place = places[0] || "";
  // 場所に合う仕事だけ出す（23章1の7の16）。場所を変えて今の仕事が合わなくなったら、合う仕事に選び直す
  const tasks = tasksAt(draft.place);
  if (!tasks.includes(draft.task)) draft.task = tasks[0] || "";
  const toF = toFields(draft.to, ms.map((m) => m.id));
  const sel = (id: string, opts: [string, string][], val: string, set: (v: string) => void) => {
    const s = h("select", { id, onchange: () => { set(s.value); rerender(); } }, opts.map(([v, l]) => h("option", { value: v }, l))) as HTMLSelectElement; s.value = val; return s;
  };
  const extra = h("textarea", { id: "bextra", rows: "2", maxlength: "300", placeholder: "ひな形で足りないときだけ。例：お客様が早く着くので、先にお風呂からお願いします", oninput: () => { draft.extra = extra.value; } }) as HTMLTextAreaElement;
  extra.value = draft.extra;
  const risk = dangerKind(draft.extra);
  const b: Brief = { day: localDay(draft.day), time: draft.time, place: draft.place, task: draft.task };
  const send = h("button", { class: "btn wide", id: "bsend", onclick: async () => {
    if (draft.busy || !draft.place || !draft.task || !toF) return;
    draft.busy = true; busy(send, true);
    const ex = draft.extra.trim(), langs = teamLangs().filter((l) => l !== "ja"), tr: Record<string, { text: string; back: string }> = {};
    for (const l of langs) { const p = placeTr(b.place, l) || plain(b.place), w = taskTr(b.task, l); if (w) tr[l] = { text: `${hm(b.time)} · ${p} · ${w}`, back: "" }; }
    const d: Record<string, unknown> = { ja: `${briefLine(b)}${ex ? `\n${ex}` : ""}`, easy: `${hm(b.time)}　${b.place}　${taskJa(b.task)}`, level: "N4", tr, quiz: [], danger: dangerKind(ex) || "", ...toF, by: S.uid, at: Date.now(), brief: b };
    if (ex) d.extra = ex;
    const keep = draft.extra; draft.extra = "";
    try { await addDoc(col("instructions"), d); toast("送りました"); } catch (e) { draft.extra = keep; toast("送れませんでした"); }
    draft.busy = false; rerender();
  } }, "この指示書を送る") as HTMLButtonElement;
  if (draft.busy) busy(send, true);
  if (!toF || !draft.task) send.disabled = true;
  return h("section", { class: "card", id: "briefform" },
    h("h2", null, "今日の指示書"),
    tip("時間、場所、仕事を選ぶだけで、外国人スタッフの言葉で届きます。スタッフは「何時・どこで・何を」に答えてから「了解」を押します。"),
    toPicker("bto", draft.to, (v) => { draft.to = v; rerender(); }),
    h("div", { class: "row wrap" },
      h("label", { class: "field" }, h("span", null, "日"), sel("bday", [["0", "今日"], ["1", "明日"]], String(draft.day), (v) => { draft.day = Number(v); })),
      h("label", { class: "field" }, h("span", null, "時間"), sel("btime", TIMES.map((x) => [x, hm(x)]), draft.time, (v) => { draft.time = v; }))),
    h("label", { class: "field" }, h("span", null, "場所"), sel("bplace", places.map((p) => [p, plain(p)]), draft.place, (v) => { draft.place = v; })),
    tasks.length ? h("label", { class: "field" }, h("span", null, "仕事"), sel("btask", tasks.map((id) => [id, plain(taskJa(id))]), draft.task, (v) => { draft.task = v; })) : null,
    h("p", { class: "sub", id: "btaskhint" }, tasks.length ? "この場所に合う仕事だけ出ます。ない仕事は、下の「自由に書いて送る」から送れます。" : "この場所に合う仕事が、ひな形にありません。下の「自由に書いて送る」から送ってください。"),
    h("label", { class: "field" }, h("span", null, "書き足し（日本語。なくてよい）"), extra),
    tip("書き足しは訳さずに日本語のまま届き、スタッフは音で聞けます（訳は有料のプランで使えるようにする予定）。書き足しがあると、確かめ問題は毎回出ます。"),
    risk ? h("div", { class: "warnbox" }, "アレルギーなど大事な話は、担当者が直接伝えてください。") : null,
    h("p", { class: "jbig", id: "bpreview" }, rb(`${dayJa(b.day)} ${hm(b.time)}　${b.place}　${taskJa(b.task)}`)),
    send);
}

// 場所の一覧と、確かめ問題をいつも出す人（担当者と現場リーダー）
export function briefSettings(): HTMLElement | null {
  if (S.role !== "admin" && S.role !== "leader") return null;
  const save = async (places: string[], alw: string[]) => {
    try { await setDoc(ref("settings/brief"), { places, always: alw, by: S.uid, at: Date.now() }); } catch (e) { toast("保存できませんでした"); }
  };
  const inp = h("input", { id: "bnewplace", maxlength: "30", placeholder: "例：2階の休憩室" }) as HTMLInputElement;
  return h("details", { class: "card", id: "briefset" }, h("summary", null, "指示書の設定（場所の一覧）"),
    h("h3", null, "宿の場所"),
    tip("宿にある場所の名前を足せます。どの宿にもある場所（フロント、客室など）は、はじめから入っています。お客様の名前や部屋番号は書かないでください。"),
    teamPlaces().length ? h("ul", { class: "plain" }, teamPlaces().map((p) => h("li", null, plain(p), " ", h("button", { class: "link small", onclick: () => void save(teamPlaces().filter((x) => x !== p), always()) }, "消す")))) : null,
    h("div", { class: "row" }, inp, h("button", { class: "btn", onclick: () => { const v = inp.value.trim().slice(0, 30); if (!v || allPlaces().includes(v)) return; void save([...teamPlaces(), v], always()); } }, "足す")));
}

// 送った指示書の、1人ずつの「了解」と時刻、「分からない」、まだ（開いただけでは印をつけない。答え合わせはしない。23章1の7の17）
export function briefSent(x: Instruction, canSee: boolean): HTMLElement[] {
  const b = cleanBrief(x.brief); if (!b) return [];
  const rs = recipients(x), reads = rs.map((u) => ({ u, r: readOf(x.id, u) }));
  const ok = reads.filter((y) => y.r?.okAt).length, unsure = reads.filter((y) => y.r?.unsureAt && !y.r.okAt).length;
  const mark = (y: (typeof reads)[number]): (HTMLElement | string)[] =>
    y.r?.okAt ? [h("span", { class: "tag ok" }, `✓ ${atJa(y.r.okAt)}`)] : y.r?.unsureAt ? [h("span", { class: "tag danger" }, "分からない")] : ["まだ"];
  return [
    h("p", null, h("span", { class: "tag" }, "指示書"), " ", rb(`${dayJa(b.day)} ${hm(b.time)}　${b.place}　${taskJa(b.task)}`)),
    x.extra ? h("p", { class: "sub" }, `書き足し：${x.extra}`) : null,
    canSee ? [h("p", { class: "stat" }, `了解 ${ok}/${rs.length}`, unsure ? `　分からない ${unsure}` : ""), h("span", { class: "bar okbar" }, h("i", { style: `width:${rs.length ? (ok / rs.length) * 100 : 0}%` }))] : h("p", { class: "sub" }, "送りました。結果は現場リーダーと担当者が見ます。"),
    canSee && rs.length ? h("ol", { class: "plain brief-res" }, reads.map((y) => h("li", null, `${who(y.u)}：`, ...mark(y)))) : null,
  ].filter(Boolean) as HTMLElement[];
}

// 担当者の「今日」と現場リーダーの「今日やること」に出す、今日の指示書のまとめ（開いてすぐ理解度が見えるように）。
// 現場リーダーは、自分が送った分だけ（ほかの人の分の結果は読めないため。25章1）
// 今日の指示書の了解と「分からない」の合計（担当者の「今日」の数字に使う）
export function briefStatsToday(): { ok: number; total: number; unsure: number } {
  let ok = 0, total = 0, unsure = 0;
  for (const x of S.instrs) { const b = cleanBrief(x.brief); if (!b || b.day !== localDay()) continue;
    for (const u of recipients(x)) { const r = readOf(x.id, u); total++; if (r?.okAt) ok++; else if (r?.unsureAt) unsure++; } }
  return { ok, total, unsure };
}
export function briefToday(go: () => void): HTMLElement | null {
  if (S.role !== "admin" && S.role !== "leader") return null;
  const today = S.instrs.map((x) => ({ x, b: cleanBrief(x.brief) })).filter((y): y is { x: Instruction; b: Brief } => !!y.b && y.b.day === localDay() && (S.role === "admin" || y.x.by === S.uid))
    .sort((a, z) => a.b.time.localeCompare(z.b.time));
  const line = ({ x, b }: { x: Instruction; b: Brief }) => {
    const outs = recipients(x).map((u) => readOf(x.id, u)), ok = outs.filter((r) => r?.okAt).length, unsure = outs.filter((r) => r?.unsureAt && !r.okAt).length;
    return h("li", null, h("b", null, `${hm(b.time)}　`), rb(`${b.place}　${taskJa(b.task)}`), h("br"),
      h("span", { class: ok === outs.length ? "tag ok" : "tag" }, `了解 ${ok}/${outs.length}`),
      unsure ? h("span", { class: "tag danger" }, `分からない ${unsure}`) : null,
      h("span", { class: "bar okbar" }, h("i", { style: `width:${outs.length ? (ok / outs.length) * 100 : 0}%` })));
  };
  return h("section", { class: "card", id: "brieftoday" }, h("h2", null, "今日の指示書"),
    today.length ? h("ul", { class: "plain" }, today.map(line)) : h("p", { class: "empty" }, "今日の指示書は、まだ送っていません。"),
    h("button", { class: "btn ghost", id: "brieftodaygo", onclick: go }, today.length ? "くわしく見る・送る" : "今日の指示書を送る"));
}

// ---------- 知らせ（アプリを開いているあいだ。担当者と現場リーダー） ----------
const SEEN = "glb-brief-seen", TOLD = "glb-brief-told";
const loadSet = (k: string): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(k) || "[]")); } catch (e) { return new Set(); } };
const keepSet = (k: string, s: Set<string>) => { try { localStorage.setItem(k, JSON.stringify([...s].slice(-300))); } catch (e) { /* なし */ } };
interface Alert { key: string; text: string; }
export function briefAlertList(now = Date.now()): Alert[] {
  if (S.role !== "admin" && S.role !== "leader") return [];
  const seen = loadSet(SEEN), out: Alert[] = [];
  for (const x of S.instrs) {
    const b = cleanBrief(x.brief); if (!b) continue;
    const rs = recipients(x);
    for (const u of rs) { const r = readOf(x.id, u); if (r?.unsureAt && !r.okAt) out.push({ key: `u:${x.id}:${u}:${r.unsureAt}`, text: `${who(u)}が「分からない」を押しました（${briefLine(b)}）` }); }
    const notOk = rs.filter((u) => !readOf(x.id, u)?.okAt);
    if (lateWarn(b, now, notOk.length)) out.push({ key: `l:${x.id}`, text: `${hm(b.time)}の指示書に、まだ「了解」がありません：${notOk.map(who).join("、")}（${plain(taskJa(b.task))}）` });
  }
  return out.filter((a) => !seen.has(a.key));
}
export const briefAlertCount = (): number => briefAlertList().length;
function tellDevice(list: Alert[]): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const told = loadSet(TOLD); let n = 0;
  for (const a of list) if (!told.has(a.key)) { told.add(a.key); n++; try { new Notification("今日の指示書", { body: a.text, tag: a.key }); } catch (e) { /* なし */ } }
  if (n) keepSet(TOLD, told);
}
export function briefAlerts(): HTMLElement | null {
  const list = briefAlertList(); if (!list.length) return null;
  tellDevice(list);
  const ask = typeof Notification !== "undefined" && Notification.permission === "default";
  return h("section", { class: "card", id: "briefalerts" }, h("h2", null, "指示書の知らせ"),
    h("ul", { class: "plain" }, list.map((a) => h("li", { class: "warnbox" }, a.text, " ",
      h("button", { class: "link small", onclick: () => { const s = loadSet(SEEN); s.add(a.key); keepSet(SEEN, s); rerender(); } }, "見た")))),
    ask ? h("button", { class: "btn ghost", id: "bnotify", onclick: () => { void Notification.requestPermission().then(() => rerender()); } }, "アプリを開いている間、スマホの知らせも出す") : null);
}
// 30分前の知らせのために、時刻が近い指示書があるときは1分ごとに描き直す
if (typeof window !== "undefined") setInterval(() => {
  if (S.role !== "admin" && S.role !== "leader") return;
  const now = Date.now();
  if (S.instrs.some((x) => { const b = cleanBrief(x.brief); return !!b && lateWarn(b, now, 1) !== lateWarn(b, now - 60000, 1); })) rerender();
}, 60000);

// ---------- 外国人スタッフ：指示書を見て「了解」を押す（答え合わせはしない。23章1の7の17） ----------
const readRef = (id: string) => ref(`instrReads/${id}_${S.uid}`);
const saveRead = (x: Instruction, d: Record<string, unknown>) => setDoc(readRef(x.id), { instr: x.id, uid: S.uid, sender: x.by, ...d }, { merge: true });
const label = (f: "place" | "task", v: string): HTMLElement => {
  const lang = curLang();
  return bi({ l: f === "place" ? placeTr(v, lang) : taskTr(v, lang), ja: f === "place" ? v : taskJa(v) });
};
const sending = new Set<string>();
export function mmBriefCard(x: Instruction): HTMLElement | null {
  const b = cleanBrief(x.brief); if (!b) return null;
  const r = readOf(x.id), lang = curLang(), day = b.day === localDay() ? t("briefToday") : b.day === localDay(1) ? t("briefTomorrow") : null;
  const head = h("div", { class: "brief-head" },
    h("p", { class: "brief-when" }, day ? bi(day) : `${Number(b.day.slice(5, 7))}/${Number(b.day.slice(8))}`, " ", h("b", null, hm(b.time))),
    h("p", null, "📍 ", label("place", b.place)), h("p", null, "🧹 ", label("task", b.task)),
    lang !== "ja" ? notChecked() : null);
  const extra = x.extra ? h("div", { class: "hint" }, h("p", { lang: "ja" }, x.extra), h("button", { class: "btn ghost", "aria-label": "音", onclick: () => speakJa(x.extra!) }, "🔊"), bi(t("briefExtraJa"))) : null;
  const danger = x.danger ? h("p", { class: "warnbox" }, bi(t("instrDanger"))) : null;
  if (r?.okAt) return h("li", { class: "card instr brief done", "data-instr": x.id }, head, extra, danger, h("span", { class: "tag ok" }, bi(t("briefOkDone"))));
  const ok = btnBi(t("briefOk"), { class: "btn wide bigok", "data-bok": x.id, onclick: async () => {
    if (sending.has(x.id)) return; sending.add(x.id); busy(ok, true);
    try { await saveRead(x, { okAt: Date.now() }); } catch (e) { toast("送れませんでした"); busy(ok, false); }
    sending.delete(x.id);
  } }) as HTMLButtonElement;
  const unsure = r?.unsureAt ? h("span", { class: "tag warn" }, bi(t("briefUnsureSent")))
    : btnBi(t("briefUnsure"), { class: "btn ghost", "data-bunsure": x.id, onclick: () => void saveRead(x, { unsureAt: Date.now() }).then(() => toastBi(t("briefUnsureSent"))).catch(() => toast("送れませんでした")) });
  return h("li", { class: "card instr brief fresh", "data-instr": x.id }, head, extra, danger, ok, h("div", { class: "row end" }, unsure));
}
export type { InstrRead };
