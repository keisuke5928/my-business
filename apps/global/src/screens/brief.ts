// 今日の指示書（23章1）。女将や担当者が、時間・場所・仕事をひな形から選んで送る。足りないときだけ日本語を書き足す。
// 外国人スタッフは「何時・どこで・何を」を答えてから「了解」を押す（決まりは lib/brief.ts）。
// 知らせ（「分からない」と、30分前に了解がない人）は、アプリを開いているあいだ画面の上に出す（無料）。
// 閉じたスマホに通知を送るにはサーバーと支払いの登録が要るので、まだ作らない（23章1の6の6）。
import { addDoc, setDoc } from "firebase/firestore";
import cfg from "../../config/brief.json";
import { S, col, ref, mmMembers, readOf, recipientsOf, rerender, teamLangs, type Instruction, type InstrRead } from "../state";
import { toFields, type ToSel } from "../lib/to";
import { toPicker, whoOf } from "./toPicker";
import { h, toast } from "../ui";
import { busy, notChecked, speakJa, toastBi } from "../common";
import { bi, btnBi, curLang, plain, rb, t, type Key } from "../i18n";
import { buildChecks, cleanBrief, lateWarn, outcomeOf, tasksForPlace, whatToAsk, wrongOf, type Brief, type BriefRead, type Field } from "../lib/brief";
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
    h("p", { class: "sub" }, "時間、場所、仕事を選ぶだけで、外国人スタッフの言葉で届きます。スタッフは「何時・どこで・何を」に答えてから「了解」を押します。"),
    toPicker("bto", draft.to, (v) => { draft.to = v; rerender(); }),
    h("div", { class: "row wrap" },
      h("label", { class: "field" }, h("span", null, "日"), sel("bday", [["0", "今日"], ["1", "明日"]], String(draft.day), (v) => { draft.day = Number(v); })),
      h("label", { class: "field" }, h("span", null, "時間"), sel("btime", TIMES.map((x) => [x, hm(x)]), draft.time, (v) => { draft.time = v; }))),
    h("label", { class: "field" }, h("span", null, "場所"), sel("bplace", places.map((p) => [p, plain(p)]), draft.place, (v) => { draft.place = v; })),
    tasks.length ? h("label", { class: "field" }, h("span", null, "仕事"), sel("btask", tasks.map((id) => [id, plain(taskJa(id))]), draft.task, (v) => { draft.task = v; })) : null,
    h("p", { class: "sub", id: "btaskhint" }, tasks.length ? "この場所に合う仕事だけ出ます。ない仕事は、下の「自由に書いて送る」から送れます。" : "この場所に合う仕事が、ひな形にありません。下の「自由に書いて送る」から送ってください。"),
    h("label", { class: "field" }, h("span", null, "書き足し（日本語。なくてよい）"), extra),
    h("p", { class: "sub" }, "書き足しは訳さずに日本語のまま届き、スタッフは音で聞けます（訳は有料のプランで使えるようにする予定）。書き足しがあると、確かめ問題は毎回出ます。"),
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
  return h("details", { class: "card", id: "briefset" }, h("summary", null, "指示書の設定（場所の一覧、いつも確かめる人）"),
    h("h3", null, "宿の場所"),
    h("p", { class: "sub" }, "宿にある場所の名前を足せます。どの宿にもある場所（フロント、客室など）は、はじめから入っています。お客様の名前や部屋番号は書かないでください。"),
    teamPlaces().length ? h("ul", { class: "plain" }, teamPlaces().map((p) => h("li", null, plain(p), " ", h("button", { class: "link small", onclick: () => void save(teamPlaces().filter((x) => x !== p), always()) }, "消す")))) : null,
    h("div", { class: "row" }, inp, h("button", { class: "btn", onclick: () => { const v = inp.value.trim().slice(0, 30); if (!v || allPlaces().includes(v)) return; void save([...teamPlaces(), v], always()); } }, "足す")),
    h("h3", null, "確かめ問題をいつも出す人"),
    h("p", { class: "sub" }, "ふつうは、同じ仕事で3回続けて正しく答えたら問いを省きます。この人には、いつも出します。"),
    mmMembers().length ? h("ul", { class: "plain" }, mmMembers().map((m) => h("li", null, h("label", null,
      h("input", { type: "checkbox", checked: always().includes(m.id), onchange: (e: Event) => { const on = (e.target as HTMLInputElement).checked; void save(teamPlaces(), on ? [...always(), m.id] : always().filter((x) => x !== m.id)); } }), " ", who(m.id))))) : h("p", { class: "empty" }, "外国人スタッフがまだいません。"));
}

// 送った指示書の、1人ずつの「了解」（開いただけでは印をつけない）と、どこで迷ったか（23章1の3の4）
const FIELD_JA: Record<Field, string> = { time: "時間", place: "場所", task: "仕事" };
export function briefSent(x: Instruction, canSee: boolean): HTMLElement[] {
  const b = cleanBrief(x.brief); if (!b) return [];
  const rs = recipients(x), outs = rs.map((u) => ({ u, r: readOf(x.id, u), o: outcomeOf(readOf(x.id, u)) }));
  const ok = outs.filter((y) => y.r?.okAt).length, first = outs.filter((y) => y.o.kind === "first").length, unsure = outs.filter((y) => y.o.kind === "unsure").length;
  const mark = (y: (typeof outs)[number]): (HTMLElement | string)[] => {
    const at = y.r?.okAt ? `✓ ${atJa(y.r.okAt)}` : "";
    if (y.o.kind === "first") return [h("span", { class: "tag ok" }, at), " 1回目で正しく答えた"];
    if (y.o.kind === "retry") return [h("span", { class: "tag ok" }, at), " ", h("span", { class: "tag warn" }, y.o.missed.length ? `${y.o.missed.map((f) => FIELD_JA[f]).join("・")}で迷った` : "選び直した")];
    if (y.o.kind === "skip") return [h("span", { class: "tag ok" }, at), " 慣れた仕事なので問いなし"];
    if (y.o.kind === "unsure") return [h("span", { class: "tag danger" }, "分からない")];
    return ["まだ"];
  };
  return [
    h("p", null, h("span", { class: "tag" }, "指示書"), " ", rb(`${dayJa(b.day)} ${hm(b.time)}　${b.place}　${taskJa(b.task)}`)),
    x.extra ? h("p", { class: "sub" }, `書き足し：${x.extra}`) : null,
    canSee ? h("p", { class: "stat" }, `了解 ${ok}/${rs.length}`, ok ? `　1回目で正しく答えた ${first}/${ok}` : "", unsure ? `　分からない ${unsure}` : "") : h("p", { class: "sub" }, "送りました。結果は現場リーダーと担当者が見ます。"),
    canSee && rs.length ? h("ol", { class: "plain brief-res" }, outs.map((y) => h("li", null, `${who(y.u)}：`, ...mark(y)))) : null,
    canSee && outs.some((y) => y.o.kind === "retry") ? h("p", { class: "sub" }, "迷った所は、指示の伝え方を見直すヒントです。人の評価には使いません。") : null,
  ].filter(Boolean) as HTMLElement[];
}

// 担当者の「今日」と現場リーダーの「今日やること」に出す、今日の指示書のまとめ（開いてすぐ理解度が見えるように）。
// 現場リーダーは、自分が送った分だけ（ほかの人の分の結果は読めないため。25章1）
export function briefToday(go: () => void): HTMLElement | null {
  if (S.role !== "admin" && S.role !== "leader") return null;
  const today = S.instrs.map((x) => ({ x, b: cleanBrief(x.brief) })).filter((y): y is { x: Instruction; b: Brief } => !!y.b && y.b.day === localDay() && (S.role === "admin" || y.x.by === S.uid))
    .sort((a, z) => a.b.time.localeCompare(z.b.time));
  const line = ({ x, b }: { x: Instruction; b: Brief }) => {
    const outs = recipients(x).map((u) => outcomeOf(readOf(x.id, u))), ok = outs.filter((o) => ["first", "retry", "skip"].includes(o.kind)).length;
    const missed = [...new Set(outs.flatMap((o) => o.missed))], unsure = outs.filter((o) => o.kind === "unsure").length;
    return h("li", null, h("b", null, `${hm(b.time)}　`), rb(`${b.place}　${taskJa(b.task)}`), h("br"),
      h("span", { class: ok === outs.length ? "tag ok" : "tag" }, `了解 ${ok}/${outs.length}`),
      missed.length ? h("span", { class: "tag warn" }, `${missed.map((f) => FIELD_JA[f]).join("・")}で迷った人あり`) : null,
      unsure ? h("span", { class: "tag danger" }, `分からない ${unsure}`) : null);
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

// ---------- 外国人スタッフ：指示書を読んで、答えてから了解 ----------
const QKEY: Record<Field, Key> = { time: "briefQtime", place: "briefQplace", task: "briefQtask" };
const tries = new Map<string, { picks: (number | undefined)[]; wrong: number[]; first: number[] | null; busy: boolean }>();
const readRef = (id: string) => ref(`instrReads/${id}_${S.uid}`);
const saveRead = (x: Instruction, d: Record<string, unknown>) => setDoc(readRef(x.id), { instr: x.id, uid: S.uid, sender: x.by, ...d }, { merge: true });
const label = (f: Field, v: string): HTMLElement => {
  const lang = curLang();
  if (f === "time") return h("span", { class: "bi" }, h("span", { class: "l1" }, hm(v)));
  return bi({ l: f === "place" ? placeTr(v, lang) : taskTr(v, lang), ja: f === "place" ? v : taskJa(v) });
};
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
  const fields = whatToAsk(S.instrReads as BriefRead[], b, x.id, !!x.extra, always().includes(S.uid));
  const checks = buildChecks(b, fields, allPlaces(), TASK_IDS, x.id);
  const st = tries.get(x.id) || { picks: [], wrong: [], first: null, busy: false }; tries.set(x.id, st);
  const finish = async (btn: HTMLButtonElement) => {
    if (st.busy) return; st.busy = true; busy(btn, true);
    const first = st.first || [];
    try { await saveRead(x, { okAt: Date.now(), asked: checks.map((c) => c.field), firstOk: first.length === 0, missed: first.map((i) => checks[i].field), correct: checks.length - first.length, total: checks.length, task: b.task, place: b.place, time: b.time }); tries.delete(x.id); }
    catch (e) { st.busy = false; toast("送れませんでした"); rerender(); }
  };
  const ok = btnBi(checks.length ? t("briefCheck") : t("briefOk"), { class: "btn", "data-bok": x.id, onclick: () => {
    if (!checks.length) return void finish(ok as HTMLButtonElement);
    const wrong = wrongOf(checks, st.picks);
    // 選んでいない問いがあるときは、まだ答え合わせをしない（1回目に数えない）
    if (checks.some((_, i) => st.picks[i] === undefined)) { st.wrong = wrong; rerender(); return; }
    if (!st.first) st.first = wrong;
    st.wrong = wrong;
    if (wrong.length) { rerender(); return; }
    void finish(ok as HTMLButtonElement);
  } }) as HTMLButtonElement;
  const unsure = r?.unsureAt ? h("span", { class: "tag warn" }, bi(t("briefUnsureSent")))
    : btnBi(t("briefUnsure"), { class: "btn ghost", "data-bunsure": x.id, onclick: () => void saveRead(x, { unsureAt: Date.now() }).then(() => toastBi(t("briefUnsureSent"))).catch(() => toast("送れませんでした")) });
  return h("li", { class: "card instr brief fresh", "data-instr": x.id }, head, extra, danger,
    checks.length ? h("div", { class: "bchecks" }, h("p", { class: "sub" }, bi(t("briefAsk"))),
      checks.map((c, i) => h("div", { class: `bq ${st.wrong.includes(i) ? "bad" : ""}`, "data-bq": c.field }, h("p", null, bi(t(QKEY[c.field]))),
        h("div", { class: "bchoices" }, c.choices.map((v, j) => h("button", { class: `btn ghost ${st.picks[i] === j ? "on" : ""}`, "aria-pressed": st.picks[i] === j ? "true" : "false", "data-pick": `${i}-${j}`,
          onclick: () => { st.picks[i] = j; st.wrong = st.wrong.filter((k) => k !== i); rerender(); } }, label(c.field, v)))))),
      st.wrong.length ? h("p", { class: "warnbox", id: "bwrong" }, bi(t("briefWrong"))) : null,
      h("p", { class: "sub" }, bi(t("briefNotEval")))) : null,
    h("div", { class: "row wrap" }, ok, unsure));
}
export type { InstrRead };
