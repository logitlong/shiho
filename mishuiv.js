// 未修・面接练习（#/m/iv…）：照 ../面接练习 的结构做，专门针对法科大学院（法学未修者コース）的面接・口述。
//   #/m/iv[/practice[/<qid>]]  单题练习：按听力台阶放题目声音（① 慢速＋字幕 → ② 慢速 → ③ 常速；Edge 神经语音）→ 3 秒想结论 → 录音（Chrome 语音识别，保留この/えっと）
//                              → 转写标出填充词和错词 → AI 点评（拆 3 份并行，先好先显示）→ 再说一遍对比
//   #/m/iv/mock                模拟面试会议室：面试官说完自动录音，停顿自动结束，附和一句再问下一个（含 AI 追问）→ 报告
//   #/m/iv/bank|docs|words|history   题库（每题带官方出处）・我的书类・错词表・记录（「この」每分钟曲线）
// 数据：个人内容（转写・记录・错词表・书类）全在服务器 data/mishu/local/（不进 git）；前端只在 mprep["m:iv:stat"] 记一个小摘要。
// 红线：种子题只来自 schools.json 官方原文（服务器逐字核对出处）；示范回答只用自己书类里的事实，没有就占位；不自创假想事案。
import { stopSpeak } from "./speak.js?v=664c9675aa";
import { dress } from "./jatext.js?v=664c9675aa";

let X, H;
export function initMishuIv(ctx, h) { X = ctx; H = h; }

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s = "") => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ja = (s) => `<span lang="ja">${esc(s)}</span>`;
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const newId = (p = "") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const ldt = (iso) => new Date(iso).toLocaleString("sv-SE").slice(0, 16); // 本地时间 YYYY-MM-DD HH:MM
const perMin = (n, sec) => (sec ? (n / sec) * 60 : 0).toFixed(1);
const API = "/api/mishu/iv/";
const call = (p, body) => H.api(API + p, body).catch((e) => ({ ok: false, error: e.message }));

// ---------- 共用数据 ----------
let D = null;          // {schools, panel, errorWords, fillers, docs}
const BANK = {};       // sid → {questions, dropped}
let HIST = null;       // 记录（按需载入）
let sid = "nichidai";
const pref = (k, d) => X.pref.get(k, d);
const setPref = (k, v) => X.pref.set(k, v);
async function load(force) {
  if (!D || force) { const r = await H.api(API + "boot"); if (!r.ok) throw new Error(r.error || "载入失败"); D = r; }
  return D;
}
async function bankOf(s = sid, force) {
  if (!BANK[s] || force) { const r = await H.api(`${API}bank?s=${encodeURIComponent(s)}`); BANK[s] = r.ok ? r : { questions: [], dropped: [] }; }
  return BANK[s];
}
const schoolObj = (s = sid) => s === "_generic" ? { id: "_generic", name: "法科大学院（共通）", fullName: "各校共通（看所有有面试的学校的官方记载）", hasIv: true } : D.schools.find((x) => x.id === s);
const myDocs = (s = sid) => D.docs.filter((d) => s === "_generic" || !d.school || d.school === s || d.school === "common" || d.school === "all");
async function saveWords(patch) {
  const r = await call("words", patch);
  if (r.ok) { D.errorWords = r.errorWords; D.fillers = r.fillers; } else X.toast(r.error || "保存失败");
}
async function saveRecord(rec) {
  const { audioUrl, ...r } = rec;
  r.school ||= sid;
  if (HIST) { const i = HIST.findIndex((h) => h.id === r.id); if (i >= 0) HIST[i] = r; else HIST.push(r); }
  await call("history", r);
}
// 前端 state 里只记一个小摘要（同步进 git 的那份 state.json 不放个人转写）
function bumpStat(rec) {
  const P = H.coll("mprep"), st = (P["m:iv:stat"] ||= { n: 0 });
  st.n = (st.n || 0) + 1; st.last = X.today();
  if (rec.duration > 5 && !rec.typed) st.kono = +perMin(rec.kono || 0, rec.duration);
  H.tick("iv", 1);
}

// ---------- 样式（只注入一次；颜色全用站点变量，浅色/深色都能用；会议室固定深色） ----------
const CSS = `
.iv { max-width: 980px; margin: 0 auto; padding-bottom: 50px; }
#iv-wh { margin-left: 10px; font-size: 12px; white-space: nowrap; }
.iv-readp .exam { max-height: 52vh; overflow: auto; white-space: pre-wrap; line-height: 1.9; padding: 12px 14px; border: 1px solid var(--line); border-radius: 8px; margin: 8px 0; font-size: 15px; }
.iv-readp textarea { width: 100%; box-sizing: border-box; }
.iv-rdt { font-variant-numeric: tabular-nums; font-size: 22px; font-weight: 600; }
.iv-rdt.late { color: #c0392b; }
.iv [hidden], .iv-room [hidden] { display: none !important; }
.iv-head select { font: inherit; font-size: 13px; color: var(--ink); background: var(--paper); border: 1px solid var(--line); border-radius: 6px; padding: 3px 6px; margin-left: auto; max-width: 320px; }
.iv button.b, .iv-room button.b, .iv-dlg button.b { border: 1px solid var(--line); border-radius: 6px; padding: 5px 14px; background: var(--paper); color: var(--ink); font-size: 14px; }
.iv button.b:hover { border-color: var(--accent); }
.iv button.b.pri, .iv-dlg button.b.pri { background: var(--accent); border-color: var(--accent); color: var(--paper); }
.iv button.b.big { font-size: 16px; padding: 9px 30px; }
.iv button.b:disabled { opacity: .5; cursor: default; }
.iv button.ivmini { font-size: 12px; color: var(--accent); border-bottom: 1px solid currentColor; margin-left: 6px; }
.iv .ivrow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 10px 0; }
.iv .ivrow .sp { flex: 1; }
.iv .tb { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 4px 0 12px; font-size: 13px; color: var(--muted); }
.iv select, .iv input[type=text], .iv input:not([type]), .iv textarea, .iv input[type=number] { font: inherit; font-size: 14px; color: var(--ink); background: var(--paper); border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; }
.iv textarea { width: 100%; line-height: 1.7; }
.iv .ivc { background: var(--paper); border: 1px solid var(--line); border-radius: 8px; padding: 14px 18px; margin: 0 0 14px; }
.iv .ivc h2 { font: 600 17px var(--serif); margin: 0 0 8px; }
.iv .ivc h3 { font: 600 14px var(--sans); margin: 14px 0 4px; }
.iv .hint { color: var(--muted); font-size: 13px; }
.iv .ok { color: var(--ok); } .iv .ng { color: var(--accent); }
.iv .errbox { border: 1px solid var(--accent); color: var(--accent); border-radius: 6px; padding: 8px 12px; margin: 8px 0; font-size: 13.5px; white-space: pre-wrap; }
.iv .loading { color: var(--muted); font-size: 13.5px; padding: 8px 0; }
.iv-off { font-size: 13px; margin: 0 0 12px; border-left: 3px solid var(--accent); padding: 4px 12px; background: var(--paper); }
.iv-off summary { cursor: pointer; color: var(--muted); }
.iv-off dl { margin: 6px 0 2px; display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; }
.iv-off dt { color: var(--muted); white-space: nowrap; }
.iv-off dd { margin: 0; white-space: pre-wrap; line-height: 1.7; }
.iv-off .src-note { color: var(--faint); font-size: 12px; margin-top: 4px; }
.iv-q { display: flex; gap: 14px; align-items: center; }
.iv-spk { width: 48px; height: 48px; border-radius: 50%; border: 1px solid var(--line); display: grid; place-items: center; flex: none; color: var(--accent); }
.iv-spk svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.iv-spk.playing { background: var(--accent); color: var(--paper); border-color: var(--accent); }
.iv-q .grow { flex: 1; }
.iv-q .eyebrow { font-size: 12px; color: var(--muted); letter-spacing: .1em; }
.iv-subs { margin-top: 10px; border-top: 1px dashed var(--line); padding-top: 10px; }
.iv-subs .qt { font-size: 19px; line-height: 1.6; }
.iv-srcline { font-size: 12.5px; color: var(--muted); margin-top: 6px; }
.iv-srcline q { color: var(--ink); }
.iv-tag { display: inline-block; font-size: 11px; color: var(--accent); border: 1px solid currentColor; border-radius: 3px; padding: 0 5px; margin-right: 6px; vertical-align: 1px; white-space: nowrap; }
.iv-tag.ai { color: var(--muted); }
.iv-tag.ok { color: var(--ok); }
.iv-stage { text-align: center; margin: 18px 0; }
.iv-cd .num { font: 600 56px/1.1 var(--serif); color: var(--accent); }
.iv-cd { color: var(--muted); }
.iv-cd .memo { margin-top: 4px; }
.iv-rtop { font-size: 14px; color: var(--muted); display: inline-flex; align-items: center; gap: 6px; }
.iv-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--accent); animation: ivblink 1.2s infinite; display: inline-block; }
@keyframes ivblink { 50% { opacity: .25; } }
.iv-rtop .sil { color: var(--accent); font-size: 13px; margin-left: 8px; }
.iv-bar { height: 4px; background: var(--line); border-radius: 2px; margin: 12px auto; max-width: 480px; overflow: hidden; }
.iv-bar div { height: 100%; width: 0; background: var(--accent); transition: width .25s linear; }
.iv-bar div.late { background: #d0342c; }
.iv-lv { height: 3px; max-width: 200px; margin: 6px auto; background: var(--line); border-radius: 2px; overflow: hidden; }
.iv-lv div { height: 100%; width: 0; background: var(--ok); transition: width .1s; }
.iv-live { min-height: 3em; color: var(--muted); white-space: pre-wrap; margin: 8px auto; max-width: 720px; text-align: left; }
.iv-stats { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.iv-stat { font-size: 13px; border: 1px solid var(--line); border-radius: 6px; padding: 3px 10px; }
.iv-stat b { font-size: 15px; }
.iv-stat.warn { border-color: var(--accent); color: var(--accent); }
.iv-tr { font-size: 16px; line-height: 2; margin: 10px 0; white-space: pre-wrap; }
.iv mark.f, .iv-room mark.f { background: var(--miss); color: inherit; border-radius: 3px; padding: 0 1px; font-weight: 600; }
.iv mark.e, .iv-room mark.e { background: var(--mark); color: inherit; border-radius: 3px; padding: 0 1px; }
.iv .hit { font-size: 13.5px; margin: 4px 0; }
.iv .jabox { background: var(--bg); border-left: 3px solid var(--ok); padding: 8px 12px; margin: 6px 0; white-space: pre-wrap; line-height: 1.9; }
.iv table.cmp { border-collapse: collapse; font-size: 13.5px; }
.iv table.cmp td, .iv table.cmp th { border-bottom: 1px solid var(--line); padding: 4px 14px 4px 0; text-align: left; }
.iv td.better { color: var(--ok); font-weight: 600; } .iv td.worse { color: var(--accent); font-weight: 600; }
.iv .err { border-bottom: 1px dashed var(--line); padding: 6px 0; font-size: 14px; }
.iv .err .said { text-decoration: line-through; color: var(--accent); }
.iv .err .corr { color: var(--ok); font-weight: 600; }
.iv-verdict { display: flex; align-items: center; gap: 22px; flex-wrap: wrap; padding: 12px 16px; border-radius: 8px; margin: 8px 0 12px; border: 1px solid var(--line); }
.iv-verdict.ok { border-color: var(--ok); } .iv-verdict.mid { border-color: #c8901e; } .iv-verdict.ng { border-color: var(--accent); }
.iv-verdict .num { display: flex; align-items: baseline; gap: 2px; flex-wrap: wrap; width: 96px; }
.iv-verdict .num b { font: 600 40px/1 var(--serif); }
.iv-verdict .num small { width: 100%; font-size: 11.5px; color: var(--muted); }
.iv-verdict.ok .num b, .iv-verdict.ok .badge { color: var(--ok); }
.iv-verdict.mid .num b, .iv-verdict.mid .badge { color: #c8901e; }
.iv-verdict.ng .num b, .iv-verdict.ng .badge { color: var(--accent); }
.iv-verdict .vtext { flex: 1; min-width: 220px; font-size: 13.5px; }
.iv-verdict .badge { font-size: 18px; font-weight: 600; }
.iv .scores { display: grid; grid-template-columns: max-content 1fr max-content; gap: 6px 14px; align-items: center; font-size: 13px; margin: 8px 0; }
.iv .sbar { height: 6px; background: var(--line); border-radius: 3px; overflow: hidden; }
.iv .sbar div { height: 100%; background: var(--accent); }
.iv .item { display: flex; gap: 10px; align-items: flex-start; border-bottom: 1px solid var(--line); padding: 8px 0; }
.iv .item .body { flex: 1; min-width: 0; }
.iv .item .sub { font-size: 12.5px; color: var(--muted); margin-top: 2px; }
.iv .item button { flex: none; }
.iv details.grp > summary { cursor: pointer; font-weight: 600; padding: 6px 0; }
.iv .prejoin { display: grid; grid-template-columns: 1.1fr 1fr; gap: 16px; }
.iv .field { display: block; margin: 0 0 10px; font-size: 13px; color: var(--muted); }
.iv .field > span { display: block; margin-bottom: 3px; }
.iv .field select { width: 100%; }
.iv .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.iv .chk { display: block; font-size: 13.5px; margin: 6px 0; }
.iv .radio { display: flex; gap: 8px; }
.iv .radio label { flex: 1; border: 1px solid var(--line); border-radius: 6px; padding: 6px 10px; font-size: 13px; cursor: pointer; }
.iv .radio label:has(input:checked) { border-color: var(--accent); }
.iv .radio small { display: block; color: var(--muted); }
.iv-chart text { font-size: 11px; fill: var(--muted); }
@media (max-width: 760px) { .iv .prejoin { grid-template-columns: 1fr; } }
/* 会议室（Zoom 风，固定深色） */
body.iv-in-room { overflow: hidden; }
.iv-room { position: fixed; inset: 0; z-index: 900; background: #1a1b1e; color: #e8e9ec; display: flex; flex-direction: column; font: 14px/1.6 var(--sans); }
.iv-room [lang=ja] { font-family: var(--sans-ja); }
.iv-room .rtop { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: 44px; padding: 0 16px; font-size: 13px; color: #c3c6cc; }
.iv-room .rtop .r { text-align: right; color: #8d9199; }
.iv-room .recb { display: inline-flex; align-items: center; gap: 5px; background: rgba(224,50,45,.15); color: #ff6b66; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; margin-right: 8px; }
.iv-room .recb i { width: 7px; height: 7px; border-radius: 50%; background: #ff4d47; animation: ivblink 1.2s infinite; }
.iv-room .rbody { flex: 1; display: flex; min-height: 0; position: relative; }
.iv-room .stage { flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 8px 20px 12px; min-width: 0; overflow: auto; }
.iv-room .tiles { display: grid; grid-template-columns: repeat(var(--n), 1fr); gap: 10px; width: 100%; max-width: 1180px; margin: 0 auto; }
.iv-room .tile { position: relative; aspect-ratio: 16/10; background: #232428; border-radius: 10px; overflow: hidden; display: grid; place-items: center; outline: 3px solid transparent; outline-offset: -3px; transition: outline-color .2s; }
.iv-room .tile.speaking { outline-color: #2bd46a; }
.iv-room .av { width: 92px; height: 92px; border-radius: 50%; display: grid; place-items: center; font-size: 34px; font-weight: 600; background: #3b4a6b; color: #fff; }
.iv-room .av.b { background: #6b3b5a; } .iv-room .av.me { background: #3b6b52; font-size: 18px; }
.iv-room .tile video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); }
.iv-room .tname { position: absolute; left: 10px; bottom: 10px; background: rgba(0,0,0,.55); padding: 2px 10px; border-radius: 6px; font-size: 12.5px; }
.iv-room .tstat { position: absolute; top: 10px; left: 10px; background: rgba(0,0,0,.5); border-radius: 6px; padding: 2px 10px; font-size: 12.5px; color: #d6d8dc; }
.iv-room .tstat:empty { display: none; }
.iv-room .treplay { position: absolute; top: 10px; right: 10px; width: 32px; height: 32px; border-radius: 8px; background: rgba(0,0,0,.5); color: #fff; display: grid; place-items: center; }
.iv-room svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.iv-room .cap { max-width: 860px; margin: 12px auto 0; background: rgba(0,0,0,.72); color: #fff; font-size: 17px; line-height: 1.6; padding: 8px 16px; border-radius: 8px; }
.iv-room .cap:empty, .iv-room .cap.off { display: none; }
.iv-room .rrec { text-align: center; margin-top: 10px; min-height: 30px; color: #d6d8dc; }
.iv-room .rrec .iv-rtop { color: #d6d8dc; }
.iv-room .rrec .iv-bar, .iv-room .rrec .iv-lv { background: #3a3c42; }
.iv-room .rrec .iv-live { color: #a7abb3; max-height: 4.8em; overflow: auto; font-size: 14px; min-height: 0; text-align: center; }
.iv-room .rrec textarea { width: min(720px, 100%); background: #232428; color: #fff; border: 1px solid #3a3c42; border-radius: 6px; padding: 6px 10px; font: 15px/1.7 var(--sans-ja); }
.iv-room button.b { background: #2e3035; border: 1px solid #3a3c42; color: #fff; border-radius: 6px; padding: 5px 14px; }
.iv-room button.b.pri { background: #2d6cdf; border-color: #2d6cdf; }
.iv-room .acts { text-align: center; margin-top: 8px; display: flex; gap: 8px; justify-content: center; }
.iv-room .panel { width: 420px; background: var(--paper); color: var(--ink); display: flex; flex-direction: column; border-left: 1px solid #3a3c42; }
.iv-room .panel.off { display: none; }
.iv-room .phead { display: flex; justify-content: space-between; align-items: center; padding: 8px 14px; border-bottom: 1px solid var(--line); font-weight: 600; }
.iv-room .pbody { flex: 1; overflow: auto; padding: 4px 14px 14px; }
.iv-room .exam { white-space: pre-wrap; line-height: 1.9; font-size: 14.5px; }
.iv-room .bub { max-width: 94%; padding: 8px 12px; border-radius: 10px; margin: 10px 0; font-size: 14px; }
.iv-room .bub .ivwho { font-size: 11.5px; color: var(--muted); display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.iv-room .bub.i { border: 1px solid var(--line); }
.iv-room .bub.c { background: var(--bg); margin-left: auto; }
.iv-room .bub .ivmeta { font-size: 11.5px; color: var(--muted); margin-top: 4px; }
.iv-room .bub audio { width: 100%; margin-top: 4px; }
.iv-room .bub .ivwhy { font-size: 12px; color: var(--muted); margin-top: 4px; }
.iv-room .bub button.lnk { font-size: 11.5px; color: var(--accent); }
.iv-room .rbar { height: 66px; background: #111214; display: flex; align-items: center; justify-content: space-between; padding: 0 16px; flex: none; }
.iv-room .rbar .side { flex: 1; display: flex; } .iv-room .rbar .side.r { justify-content: flex-end; }
.iv-room .ivctl { display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-width: 70px; height: 54px; color: #e8e9ec; font-size: 11.5px; border-radius: 8px; padding: 6px 8px; }
.iv-room .ivctl:hover { background: #2a2b2f; }
.iv-room .ivctl.on { color: #6ea2ff; }
.iv-room .ivctl.live { color: #2bd46a; }
.iv-room .ivctl.static:hover { background: none; }
.iv-room .leave { background: #d0342c; color: #fff; font-weight: 600; padding: 9px 18px; border-radius: 8px; }
.iv-room .mid { display: flex; gap: 4px; }
.iv-room .iv-cd .num { font-size: 40px; color: #6ea2ff; }
.iv-room .loading { color: #d6d8dc; }
.iv-room .errbox { color: #ff8f8a; border: 1px solid #ff8f8a; border-radius: 6px; padding: 8px; margin: 8px auto; max-width: 720px; white-space: pre-wrap; }
@media (max-width: 900px) { .iv-room .tiles { --n: 1 !important; max-width: 520px; } .iv-room .panel { position: absolute; right: 0; top: 0; bottom: 0; width: min(420px, 100%); } }
.iv-dlg { border: 1px solid var(--line); border-radius: 8px; background: var(--paper); color: var(--ink); padding: 16px 20px; min-width: 360px; }
.iv-dlg label { display: block; font-size: 13px; color: var(--muted); margin: 6px 0; }
.iv-dlg input { display: block; width: 100%; font: inherit; color: var(--ink); background: var(--bg); border: 1px solid var(--line); border-radius: 6px; padding: 4px 8px; margin-top: 2px; }
`;
function injectCSS() {
  if ($("#mishuiv-css")) return;
  const s = document.createElement("style");
  s.id = "mishuiv-css"; s.textContent = CSS;
  document.head.append(s);
}
const ICON = {
  spk: `<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`,
  cc: `<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 10.5a2 2 0 1 0 0 3M17 10.5a2 2 0 1 0 0 3"/></svg>`,
  mic: `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>`,
  chat: `<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/></svg>`,
  video: `<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="m15.5 10 6-3.5v11l-6-3.5"/></svg>`,
  replay: `<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  doc: `<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/></svg>`,
};

// ---------- 声音（Edge 神经语音：/api/tts?text=&voice=&rate=） ----------
const VOICES = { "ja-JP-KeitaNeural": "Keita（男）", "ja-JP-NanamiNeural": "Nanami（女）" };
let player = null, playBtn = null;
const ttsUrl = (text, voice, rate = 0) => H.url(`/api/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voice)}&rate=${rate}`);
function stopAudio() {
  if (player) { player.pause(); player.onended = player.onerror = null; player = null; }
  playBtn?.classList.remove("playing"); playBtn = null;
}
// 播放，读完（或失败）时 resolve(true/false)
function playTTS(text, voice, rate = 0, btn) {
  stopAudio(); stopSpeak();
  return new Promise((resolve) => {
    const a = (player = new Audio(ttsUrl(text, voice, rate)));
    playBtn = btn || null;
    const done = (ok) => { btn?.classList.remove("playing"); a.onended = a.onerror = null; if (player === a) player = null; resolve(ok); };
    a.onended = () => done(true);
    a.onerror = () => done(false);
    btn?.classList.add("playing");
    a.play().catch(() => done(false)); // 浏览器不让自动播放：等用户点喇叭
  });
}
// ---------- 听力台阶（听力弱的人不能一上来就「常速、无字幕」）：① 慢速＋字幕 → ② 慢速、先不看字幕 → ③ 常速、先不看字幕 ----------
//   每题听完自己按「听懂了 / 没听懂」；同一级连续 HEAR_UP 次听懂 → 升一级，连续 2 次没听懂 → 降一级。只升降语速和字幕，不影响评分。
//   次数是本站的练习设计，不是学校标准。记录：mprep["m:iv:hear"] = {step, ok, ng}
const HEAR = { 1: ["① 慢速 ＋ 字幕", -30, true], 2: ["② 慢速，先不看字幕", -20, false], 3: ["③ 常速，先不看字幕", 0, false] };
const HEAR_UP = 4;
const hear = () => (H.coll("mprep")["m:iv:hear"] ||= { step: 1, ok: 0, ng: 0 });
function heard(good) {
  const h = hear(), from = h.step;
  if (good) { h.ok = (h.ok || 0) + 1; h.ng = 0; if (h.ok >= HEAR_UP && h.step < 3) { h.step++; h.ok = 0; } }
  else { h.ng = (h.ng || 0) + 1; h.ok = 0; if (h.ng >= 2 && h.step > 1) { h.step--; h.ng = 0; } }
  X.save();
  return h.step - from;
}
const prefetch = (text, voice, rate = 0) => fetch(ttsUrl(text, voice, rate)).catch(() => {});

// ---------- 语音识别（Chrome webkitSpeechRecognition：ja-JP、连续、保留填充词） ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let useLocal = false, localChecked = false;
async function checkLocal() {
  if (localChecked || !SR?.available) return; localChecked = true;
  const opts = { langs: ["ja-JP"], processLocally: true };
  try {
    const st = await SR.available(opts);
    if (st === "available") useLocal = true;
    else if (st === "downloadable" || st === "downloading") SR.install(opts).then((ok) => { if (ok) useLocal = true; }).catch(() => {});
  } catch {}
}
const tidy = (t) => t.replace(/\s+(?=[^\x00-\x7f])|(?<=[^\x00-\x7f])\s+/g, "").trim(); // 本机识别的日文词间空格去掉
function makeRecognizer(onText) {
  let rec = null, listening = false, draft = "", tail = "", doneResolve = null;
  const keepTail = () => { if (tail) draft += tail + "、"; tail = ""; };
  const result = () => draft.replace(/[、\s]+$/, "");
  function start() {
    rec = new SR();
    const me = rec, startedAt = Date.now();
    rec.lang = "ja-JP"; rec.continuous = true; rec.interimResults = true;
    if (useLocal) rec.processLocally = true;
    rec.onresult = (e) => {
      if (rec !== me) return;
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) { const t = tidy(r[0].transcript); if (t) draft += t + "、"; } else interim += r[0].transcript;
      }
      tail = tidy(interim);
      onText(draft + tail);
    };
    rec.onerror = (e) => {
      if (rec !== me || e.error === "no-speech" || e.error === "aborted") return;
      if (useLocal && (e.error === "language-not-supported" || e.error === "service-not-allowed")) { useLocal = false; return; }
      onText(draft + tail + `\n⚠ 识别出错：${e.error}`);
    };
    rec.onend = () => { // Chrome 静音一会儿会自己停，这里接着听
      if (rec !== me) return;
      keepTail();
      if (!listening) { doneResolve?.(result()); return; }
      setTimeout(() => { if (listening) try { start(); } catch {} }, Date.now() - startedAt > 2000 ? 0 : 500);
    };
    rec.start();
  }
  return {
    start() { listening = true; draft = ""; tail = ""; start(); },
    stop() { // 停止后 Chrome 还会把最后一句交回来，等 onend 再拿结果
      listening = false;
      return new Promise((resolve) => {
        doneResolve = resolve;
        try { rec.stop(); } catch { keepTail(); resolve(result()); }
        setTimeout(() => { keepTail(); resolve(result()); }, 3000);
      });
    },
    abort() { listening = false; try { rec?.abort(); } catch {} },
  };
}
// ---------- 本机 Whisper（mlx-whisper，tools/mishu-stt.mjs）：录完整段送本机转写，比浏览器识别准，Safari 也能用；没有时退回 Chrome 识别 ----------
let WH = { state: "off" };
const whisperOn = () => pref("ivWhisper", "1") === "1" && (WH.state === "ready" || WH.state === "loading");
async function whisperWarm() {
  try { WH = await H.api("/api/mishu/stt-warm", {}); } catch { WH = { state: "none" }; }
  for (let i = 0; i < 40 && WH.state === "loading"; i++) { whLabel(); await sleep(1500); try { WH = await H.api("/api/mishu/stt"); } catch { break; } }
  whLabel();
}
function whLabel() {
  const el = $("#iv-wh"); if (!el) return;
  const st = { ready: "就绪", loading: "加载模型中…", error: "用不了", none: "没有本机服务", off: "未启动" }[WH.state] || WH.state;
  el.innerHTML = `<label title="${esc(WH.error || "录完整段在这台电脑上转写（whisper-large-v3-turbo），录音不出这台电脑；关掉就用浏览器自带的识别")}"><input type="checkbox" id="iv-whon" ${pref("ivWhisper", "1") === "1" ? "checked" : ""} ${WH.state === "ready" || WH.state === "loading" ? "" : "disabled"}> 本机 Whisper 转写：${st}</label>`;
  $("#iv-whon").onchange = (e) => setPref("ivWhisper", e.target.checked ? "1" : "0");
}
async function whisperText(blob, ms = 60000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(H.url("/api/mishu/stt"), { method: "POST", headers: { "Content-Type": blob.type || "audio/webm" }, body: blob, signal: ctl.signal });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    return String(d.text || "").trim();
  } finally { clearTimeout(t); }
}

let mic = null;
async function getMic() {
  if (!SR && !whisperOn()) throw new Error("这个浏览器没有语音识别，本机 Whisper 也没开：请用 Chrome 打开（或勾选「打字回答」）。");
  try { if (!mic || !mic.active) mic = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { throw new Error("没有拿到麦克风权限。请在地址栏左边允许麦克风（或勾选「打字回答」）。"); }
  return mic;
}
function releaseMic() { if (mic) { mic.getTracks().forEach((t) => t.stop()); mic = null; } }

// ---------- 录音（单题和模拟面试共用）：3 秒想结论 → 录音 → {text, duration, audioUrl, typed} ----------
let REC = null; // 正在进行的一次回答，离开页面时 abort
const ABORT = "__abort";
async function recordAnswer(box, { limit = 0, think = 3, silence = 0, typed = false, room = null, memo = "", whisperWait = 60000 } = {}) {
  const tok = { aborted: false, finish: null };
  tok.abort = () => { tok.aborted = true; tok.finish?.(); };
  REC = tok;
  const check = () => { if (tok.aborted) throw new Error(ABORT); };
  if (think) {
    box.innerHTML = `<div class="iv-cd"><div class="num">${think}</div><div>先想好<b>结论的第一句</b>（「〜です。理由は二つあります」）</div>${memo ? `<div class="memo" lang="ja">${esc(memo)}</div>` : ""}</div>`;
    for (let n = think; n > 0; n--) { check(); $(".num", box).textContent = n; await sleep(1000); }
  }
  check();
  if (typed || (!SR && !whisperOn())) return typedAnswer(box, { limit, tok });
  const stream = await getMic();
  check();
  box.innerHTML = `<div class="iv-rtop"><span class="iv-dot"></span> 录音中 <span class="t">0</span> 秒${limit ? ` / 限时 ${limit} 秒` : "（不限时）"}<span class="sil"></span></div>
    <div class="iv-bar"><div></div></div><div class="iv-lv"><div></div></div><div class="iv-live" lang="ja"></div><button class="b stop">说完了（空格键）</button>`;
  room?.micOn(true);
  const live = $(".iv-live", box), bar = $(".iv-bar div", box), stopBtn = $(".stop", box);
  const chunks = [];
  const mr = new MediaRecorder(stream);
  mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const recStopped = new Promise((r) => (mr.onstop = r));
  // 音量：开头 0.6 秒当环境噪音，开口以后停顿 silence 秒就算说完
  const actx = new AudioContext(), an = actx.createAnalyser();
  an.fftSize = 1024;
  actx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  let floor = 0, nFloor = 0, spoke = 0, lastVoice = Date.now(), lastText = "";
  const recog = SR ? makeRecognizer((t) => { live.textContent = t; if (t !== lastText) { lastText = t; lastVoice = Date.now(); spoke += 0.5; } }) : null;
  if (!recog) live.innerHTML = `<span class="hint">（说完后由本机 Whisper 一起转写）</span>`;
  mr.start(); recog?.start();
  const t0 = Date.now();
  await new Promise((resolve) => {
    const finish = () => { clearInterval(tick); document.removeEventListener("keydown", onKey); tok.finish = null; resolve(); };
    tok.finish = finish;
    const onKey = (e) => { if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) { e.preventDefault(); finish(); } };
    document.addEventListener("keydown", onKey);
    stopBtn.onclick = finish;
    const tick = setInterval(() => {
      const s = (Date.now() - t0) / 1000;
      an.getFloatTimeDomainData(buf);
      const rms = Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length);
      if (s < 0.6) { floor += rms; nFloor++; }
      const thr = Math.max(0.012, (nFloor ? floor / nFloor : 0) * 2.5);
      const lv = $(".iv-lv div", box); if (lv) lv.style.width = Math.min(100, rms * 800) + "%";
      room?.meSpeaking(s >= 0.6 && rms > thr);
      if (s >= 0.6 && rms > thr) { lastVoice = Date.now(); spoke += 0.1; }
      const quiet = (Date.now() - lastVoice) / 1000, sil = $(".sil", box);
      if (silence && spoke >= 0.8 && quiet >= 1) {
        const left = Math.ceil(silence - quiet);
        if (sil) sil.textContent = left > 0 ? `停顿中… ${left}` : "";
        if (quiet >= silence) return finish();
      } else if (sil) sil.textContent = "";
      const te = $(".t", box); if (te) te.textContent = Math.floor(s);
      if (limit) { bar.style.width = Math.min(100, (s / limit) * 100) + "%"; bar.classList.toggle("late", s > limit * 0.85); }
      if (limit && s >= limit) finish();
    }, 100);
  });
  actx.close();
  room?.meSpeaking(false); room?.micOn(false);
  const duration = Math.round((Date.now() - t0) / 1000);
  try { mr.stop(); } catch {}
  if (tok.aborted) { recog?.abort(); throw new Error(ABORT); }
  stopBtn.disabled = true;
  live.textContent += "\n（正在整理最后一句…）";
  const [chrome = ""] = await Promise.all([recog ? recog.stop() : "", recStopped]);
  const blob = new Blob(chunks, { type: mr.mimeType });
  let text = chrome, via = recog ? "chrome" : "";
  if (whisperOn() && blob.size > 1500 && !tok.aborted) {
    live.textContent = (chrome ? chrome + "\n" : "") + "（本机 Whisper 转写中…）";
    try { const w = await whisperText(blob, WH.state === "ready" ? whisperWait : Math.max(whisperWait, 40000)); if (w) { text = w; via = "whisper"; } }
    catch {} // 转写失败或超时：用浏览器识别的结果
  }
  if (tok.aborted) throw new Error(ABORT);
  box.innerHTML = "";
  if (REC === tok) REC = null;
  return { text, chrome, via, duration, audioUrl: URL.createObjectURL(blob) };
}
// 打字回答：没有 Chrome 语音识别或没有麦克风时用
function typedAnswer(box, { limit, tok }) {
  box.innerHTML = `<div class="iv-rtop">⌨ 打字回答 <span class="t">0</span> 秒${limit ? ` / 参考 ${limit} 秒` : ""}${SR ? "" : `<span class="hint">（这个浏览器没有语音识别，请用 Chrome 练口语）</span>`}</div>
    <textarea rows="5" lang="ja" placeholder="用日语写下你会说的话（です・ます体）。Ctrl+Enter 提交"></textarea><div class="ivrow" style="justify-content:center"><button class="b pri go">提交</button></div>`;
  const ta = $("textarea", box), t0 = Date.now();
  ta.focus();
  const timer = setInterval(() => { const te = $(".t", box); if (te) te.textContent = Math.floor((Date.now() - t0) / 1000); }, 1000);
  return new Promise((resolve, reject) => {
    const done = () => {
      clearInterval(timer); tok.finish = null;
      if (tok.aborted) return reject(new Error(ABORT));
      const text = ta.value.trim(); box.innerHTML = "";
      if (REC === tok) REC = null;
      resolve({ text, duration: Math.round((Date.now() - t0) / 1000), typed: true });
    };
    tok.finish = done;
    $(".go", box).onclick = done;
    ta.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); done(); } };
  });
}

// ---------- 规则检查：填充词・错词 ----------
const errKey = (said) => String(said || "").replace(/（[^）]*）|\([^)]*\)/g, "").trim();
function analyze(rec) {
  const t = rec.transcript || "";
  const fillers = Object.fromEntries(D.fillers.map((f) => [f, 0]));
  const fl = [...D.fillers].sort((a, b) => b.length - a.length);
  if (fl.length) for (const m of t.matchAll(new RegExp(fl.map(reEsc).join("|"), "g"))) fillers[m[0]]++;
  rec.fillers = fillers;
  rec.fillerTotal = Object.values(fillers).reduce((a, b) => a + b, 0);
  rec.kono = fillers["この"] || 0;
  rec.errorHits = D.errorWords.filter((e) => errKey(e.said) && t.includes(errKey(e.said))).map((e) => e.said);
  return rec;
}
function highlight(t) {
  const items = [...D.errorWords.map((e) => ({ k: errKey(e.said), c: "e" })), ...D.fillers.map((f) => ({ k: f, c: "f" }))]
    .filter((x) => x.k).sort((a, b) => b.k.length - a.k.length);
  if (!items.length) return esc(t);
  const cls = Object.fromEntries(items.map((x) => [x.k, x.c]).reverse()); // 同一个词错词优先
  let out = "", last = 0;
  for (const m of t.matchAll(new RegExp(items.map((x) => reEsc(x.k)).join("|"), "g"))) {
    out += esc(t.slice(last, m.index)) + `<mark class="${cls[m[0]]}">${esc(m[0])}</mark>`;
    last = m.index + m[0].length;
  }
  return out + esc(t.slice(last));
}
const hitsHTML = (hits) => (hits || []).map((said) => {
  const e = D.errorWords.find((x) => x.said === said);
  return e ? `<div class="hit">⚠ ${ja(e.said)} → ${ja(e.correct)} ${e.note ? `<span class="hint">${esc(e.note)}</span>` : ""}</div>` : "";
}).join("");

// ---------- 错词表：加入（对话框） ----------
function addWordDialog({ said = "", correct = "", note = "" } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement("dialog");
    dlg.className = "iv-dlg";
    dlg.innerHTML = `<b>加入错词表</b><label>说错的<input class="s" lang="ja" value="${esc(said)}"></label><label>正确说法<input class="c" lang="ja" value="${esc(correct)}"></label>
      <label>说明（可选）<input class="n" value="${esc(note)}"></label><div style="display:flex;gap:8px;margin-top:10px"><button class="b pri ok">加入</button><button class="b no">取消</button></div>`;
    document.body.append(dlg); dlg.showModal();
    (correct ? $(".ok", dlg) : said ? $(".c", dlg) : $(".s", dlg)).focus();
    const close = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    $(".no", dlg).onclick = () => close(false);
    $(".ok", dlg).onclick = async () => {
      const w = { said: $(".s", dlg).value.trim(), correct: $(".c", dlg).value.trim(), note: $(".n", dlg).value.trim() };
      if (!w.said || !w.correct) return alert("“说错的”和“正确说法”都要填");
      if (!D.errorWords.some((e) => errKey(e.said) === errKey(w.said))) await saveWords({ errorWords: [...D.errorWords, w] });
      close(true);
    };
  });
}
function bindAdd(root, lookup) {
  $$("[data-addw]", root).forEach((b) => (b.onclick = async () => { if (await addWordDialog(lookup[b.dataset.addw])) b.replaceWith("已加入 ✓"); }));
}

// ---------- 页面框架 ----------
const TABS = [["practice", "单题练习"], ["mock", "模拟面试"], ["bank", "题库・出处"], ["docs", "我的书类"], ["words", "错词表"], ["history", "记录"]];
function cleanup() {
  REC?.abort(); REC = null;
  stopAudio();
  if (M && !M.done) endRoomSilently();
  closeRoom();
  setCam(false);
  releaseMic();
}
export async function viewIv(a, b) {
  injectCSS();
  X.onLeave(cleanup);
  H.mark();
  checkLocal();
  const tab = TABS.some(([k]) => k === (a || "").split("?")[0]) ? a.split("?")[0] : "practice";
  b = (b || "").split("?")[0];
  sid = pref("ivSchool", "nichidai");
  X.app.innerHTML = `<div class="iv"><div class="toc-head iv-head">${H.back()}<h1>面接・口述练习</h1><select id="iv-school" title="志望校：面试官的关注点按这所学校的官方记载来"></select><span id="iv-wh" class="hint"></span></div>
    <div class="m-tabs">${TABS.map(([k, n]) => `<a href="#/m/iv/${k}" class="${k === tab ? "on" : ""}">${n}</a>`).join("")}</div>
    <div id="iv-off"></div><div id="ivb"><div class="loading">载入中…</div></div></div>`;
  try { await load(); } catch (e) { $("#ivb").innerHTML = H.needLocal("面接练习"); return; }
  if (sid !== "_generic" && !D.schools.some((s) => s.id === sid)) sid = "nichidai";
  renderSchoolSelect();
  if (WH.state === "ready") whLabel(); else whisperWarm();
  $("#iv-school").onchange = () => { setPref("ivSchool", $("#iv-school").value); X.route(); };
  const box = $("#ivb");
  if (tab !== "words" && tab !== "history" && tab !== "docs") $("#iv-off").innerHTML = officialBox(schoolObj(), tab === "mock");
  if (tab === "practice") return viewPractice(box, b);
  if (tab === "mock") return viewMock(box);
  if (tab === "bank") return viewBank(box);
  if (tab === "docs") return viewDocs(box);
  if (tab === "words") return viewWords(box);
  if (tab === "history") return viewHistory(box);
}
function renderSchoolSelect() {
  const opt = (s) => `<option value="${s.id}" ${s.id === sid ? "selected" : ""}>${esc(s.name)}${s.hasIv ? "" : "（未修一般无面试）"}</option>`;
  const prim = D.schools.filter((s) => s.primary), iv = D.schools.filter((s) => !s.primary && s.hasIv), no = D.schools.filter((s) => !s.primary && !s.hasIv);
  $("#iv-school").innerHTML = `<optgroup label="主攻">${prim.map(opt).join("")}</optgroup>
    <optgroup label="通用"><option value="_generic" ${sid === "_generic" ? "selected" : ""}>法科大学院（各校共通）</option></optgroup>
    <optgroup label="有面接・口述的学校">${iv.map(opt).join("")}</optgroup><optgroup label="未修一般选拔没有面试">${no.map(opt).join("")}</optgroup>`;
}
// 官方原文（schools.json）：面试官关注点的唯一来源，界面上直接给看
function officialBox(s, open) {
  if (!s) return "";
  if (s.id === "_generic") {
    const L = D.schools.filter((x) => x.hasIv);
    return `<details class="iv-off" ${open ? "open" : ""}><summary>面试官的关注点：各校官方记载（${L.length} 校有面接・口述）</summary>
      <dl>${L.map((x) => `<dt>${esc(x.name)}</dt><dd lang="ja">${esc(x.interview)}</dd>`).join("")}</dl><div class="src-note">出处：data/mishu/sync/schools.json（各校募集要项・公式网站整理）</div></details>`;
  }
  const rows = [["面接・口述", s.interview], ["求める人物像", s.persona], ["提出書類", s.documents], ["配点", s.weights], ["開講", s.schedule]].filter(([, v]) => v);
  return `<details class="iv-off" ${open ? "open" : ""}><summary>面试官的关注点：${esc(s.name)} 官方记载${s.hasIv ? "" : "（注意：未修一般选拔没有面试，只能练书类深挖）"}</summary>
    <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd lang="ja">${esc(v)}</dd>`).join("")}</dl>
    <div class="src-note">出处：data/mishu/sync/schools.json${(s.links || []).slice(0, 3).map((l) => ` · <a class="link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join("")}</div></details>`;
}
const srcLine = (q) => {
  if (!q) return "";
  if (q.kind === "custom") return `<span class="iv-tag">自己加的</span>出处：${esc(q.src?.note || "")}`;
  const s = q.src || {};
  const where = s.doc ? s.fieldName : `${esc(s.schoolName || "")}・${esc(s.fieldName || s.field || "")}`;
  return `<span class="iv-tag ${q.kind === "gen" ? "ai" : "ok"}">${q.kind === "gen" ? "AI 推导・出处已核对" : "官方原文"}</span>${where}：<q lang="ja">${esc(s.text || "")}</q>`;
};
function waiting(el, text) {
  const t0 = Date.now();
  const draw = () => { el.innerHTML = `<div class="loading">${esc(text)}… 已等 ${Math.floor((Date.now() - t0) / 1000)} 秒</div>`; };
  draw();
  const t = setInterval(draw, 1000);
  return () => clearInterval(t);
}

// ======================================================================
// 单题练习
// ======================================================================
let cur = null, attempts = [];
async function viewPractice(box, qid) {
  const B = await bankOf();
  const cats = [...new Set(B.questions.map((q) => q.cat))];
  const D0 = myDocs();
  box.innerHTML = `<div class="tb">
      <select id="iv-cat"><option value="">全部（${B.questions.length} 题）</option>${cats.map((c) => `<option>${esc(c)}</option>`).join("")}</select>
      <button class="b" id="iv-nextq">换一题</button>
      <label>声音 <select id="iv-voice">${Object.entries(VOICES).map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}<option value="random">随机</option></select></label>
      <label>听力台阶 <select id="iv-hear">${Object.entries(HEAR).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("")}</select></label>
      <label>时间 <select id="iv-limit"><option value="60">限时 60 秒</option><option value="90">限时 90 秒</option><option value="120">限时 120 秒</option><option value="0">不限时</option></select></label>
      <label><input type="checkbox" id="iv-typed" ${SR || whisperOn() ? "" : "checked"}> 打字回答</label>
    </div>
    <div class="ivc"><div class="iv-q"><button class="iv-spk" id="iv-play" title="再听一次">${ICON.spk}</button>
      <div class="grow"><div class="eyebrow">面试官的问题</div><span id="iv-qhint" class="hint">面试官在提问，请听…</span></div>
      <button class="b" id="iv-subbtn">显示字幕</button></div>
      <div id="iv-subs" class="iv-subs" hidden><div><span class="iv-tag" id="iv-qcat"></span></div><div class="qt" id="iv-qtext" lang="ja"></div><div class="iv-srcline" id="iv-qsrc"></div></div>
      <div class="ivrow" id="iv-heard"></div>
      <div class="hint" style="margin-top:8px">${D0.length ? `面试官和点评会参照你的书类：${D0.map((d) => `《${esc(d.title)}》`).join("")}` : `还没有登记书类：示范回答里你的经历会用「（ここにあなたの経験）」占位。<a class="link" href="#/m/prep/doc">去「书类」写 →</a>`}</div></div>
    <div class="iv-stage"><button class="b pri big" id="iv-start">开始回答</button><div id="iv-rec"></div></div>
    <div id="iv-result" hidden></div>`;
  for (const [id, k, d] of [["iv-voice", "ivVoice", "ja-JP-KeitaNeural"], ["iv-limit", "ivLimit", "90"]]) {
    $("#" + id).value = pref(k, d);
    $("#" + id).onchange = () => { setPref(k, $("#" + id).value); if (id !== "iv-limit" && cur) { cur._voice = null; playQ(); } };
  }
  $("#iv-hear").value = hear().step;
  $("#iv-hear").onchange = () => { Object.assign(hear(), { step: +$("#iv-hear").value, ok: 0, ng: 0 }); X.save(); if (cur) { setSubs(HEAR[hear().step][2]); playQ(); } };
  $("#iv-cat").value = cats.includes(pref("ivCat", "")) ? pref("ivCat", "") : "";
  $("#iv-cat").onchange = () => { setPref("ivCat", $("#iv-cat").value); pick(); };
  $("#iv-nextq").onclick = pick;
  $("#iv-play").onclick = playQ;
  $("#iv-subbtn").onclick = () => setSubs($("#iv-subs").hidden);
  $("#iv-start").onclick = startAnswer;
  if (!B.questions.length) { $("#iv-qhint").textContent = "这所学校还没有题。去「题库・出处」从官方原文推导，或自己加。"; $("#iv-start").disabled = true; return; }
  const hq = qid && B.questions.find((q) => q.id === qid);
  if (hq) showQ(hq); else pick();
  function pick() {
    const c = $("#iv-cat").value, pool = B.questions.filter((q) => !c || q.cat === c);
    if (!pool.length) return;
    let n; do { n = pool[Math.floor(Math.random() * pool.length)]; } while (pool.length > 1 && n === cur);
    showQ(n);
  }
}
function setSubs(show) { const s = $("#iv-subs"); if (!s) return; s.hidden = !show; $("#iv-subbtn").textContent = show ? "隐藏字幕" : "显示字幕"; }
const qVoice = () => (cur._voice ||= $("#iv-voice").value === "random" ? (Math.random() < 0.5 ? "ja-JP-KeitaNeural" : "ja-JP-NanamiNeural") : $("#iv-voice").value);
async function playQ() {
  if (!cur) return;
  $("#iv-qhint").textContent = "面试官在提问，请听…";
  const ok = await playTTS(cur.q, qVoice(), HEAR[hear().step][1], $("#iv-play"));
  const h = $("#iv-qhint"); if (h) h.textContent = ok ? "点左边的喇叭可以再听一次" : "声音没有自动播放：题目先用字幕显示，点左边的喇叭可以听";
  if (!ok) setSubs(true); // 没声音时不能让页面看起来是空的
}
// 听完自己判断；没听懂就给字幕、再慢速放一遍，这题照样可以练着答
function drawHeard() {
  const el = $("#iv-heard"); if (!el) return;
  const h = hear();
  el.innerHTML = `<button class="b" data-h="1">${h.step === 1 ? "不看字幕也能听懂" : "听懂了"}</button><button class="b" data-h="0">没听懂${h.step === 1 ? "，要看字幕" : "，看字幕"}</button>
    <span class="hint">${h.step < 3 ? `连续 ${HEAR_UP} 题听懂 → 升到${HEAR[h.step + 1][0]}（现在 ${h.ok || 0}/${HEAR_UP}）` : "已经是考场的听法"}</span>`;
  el.querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => {
    const good = b.dataset.h === "1", d = heard(good), s = hear().step;
    if ($("#iv-hear")) $("#iv-hear").value = s;
    el.innerHTML = `<span class="hint">${good ? "✓ 记下了。" : "字幕打开了，点词可以看读音和意思；再听一遍慢速，对着字幕找没听出来的地方。"}${d > 0 ? `<b>从下一题起升到 ${HEAR[s][0]}</b>` : d < 0 ? `连着没听懂，从下一题起退回 ${HEAR[s][0]}` : ""}</span>`;
    if (!good) { setSubs(true); playTTS(cur.q, qVoice(), -30, $("#iv-play")); }
  }));
}
function showQ(q) {
  cur = q; attempts = [];
  history.replaceState(null, "", `#/m/iv/practice/${q.id}`);
  setSubs(HEAR[hear().step][2]); drawHeard();
  $("#iv-qcat").textContent = q.cat; $("#iv-qtext").innerHTML = `<div>${esc(q.q)}</div>`; dress($("#iv-qtext").children, { title: "面接の質問", book: H.wordBook }); $("#iv-qsrc").innerHTML = srcLine(q);
  $("#iv-result").hidden = true; $("#iv-result").innerHTML = "";
  $("#iv-start").hidden = false;
  playQ();
}
async function startAnswer() {
  if (!cur) return;
  stopAudio();
  $("#iv-start").hidden = true; $("#iv-result").hidden = true;
  let r;
  try { r = await recordAnswer($("#iv-rec"), { limit: +$("#iv-limit").value, typed: $("#iv-typed").checked }); }
  catch (e) { if (e.message !== ABORT) { alert(e.message); const s = $("#iv-start"); if (s) s.hidden = false; } return; }
  const rec = analyze({ id: newId("a"), type: "answer", date: new Date().toISOString(), school: sid, qid: cur.id, cat: cur.cat, question: cur.q,
    attempt: attempts.length + 1, duration: r.duration, transcript: r.text, typed: !!r.typed, via: r.via || "", chrome: r.via === "whisper" && r.chrome !== r.text ? r.chrome : "" });
  attempts.push({ ...rec, audioUrl: r.audioUrl });
  await saveRecord(rec); bumpStat(rec);
  showResult();
}
function showResult() {
  const a = attempts.at(-1), box = $("#iv-result");
  setSubs(true);
  box.hidden = false;
  box.innerHTML = `<div class="ivc"><div class="ivrow"><h2 style="margin:0">第 ${a.attempt} 次${a.typed ? "（打字）" : ""}</h2>${a.via ? `<span class="hint">转写：${a.via === "whisper" ? "本机 Whisper" : "浏览器识别"}</span>` : ""}<span class="sp"></span>${a.audioUrl ? `<audio controls src="${a.audioUrl}"></audio>` : ""}</div>
      <div id="iv-ana"></div>${a.chrome ? `<details><summary class="hint">浏览器识别的版本（对照）</summary><div class="iv-tr" lang="ja">${esc(a.chrome)}</div></details>` : ""}
      <div class="ivrow"><button class="b" id="iv-seladd">把选中的文字加入错词表</button><span class="hint">先用鼠标在上面的转写文字里选中说错的部分</span></div>
      <details><summary class="hint">识别错了？手动修改转写文字</summary><textarea id="iv-tredit" rows="4" lang="ja">${esc(a.transcript)}</textarea><button class="b" id="iv-trsave">用修改后的文字重新检查</button></details></div>
    <div id="iv-cmp"></div>
    <div class="ivrow"><button class="b pri" id="iv-review">AI 点评</button><button class="b" id="iv-again">再说一遍</button><button class="b" id="iv-new">下一题</button></div>
    <div id="iv-rv"></div>`;
  renderAnalysis(a); renderCompare();
  $("#iv-again").onclick = startAnswer;
  $("#iv-new").onclick = () => $("#iv-nextq").click();
  $("#iv-trsave").onclick = async () => { a.transcript = $("#iv-tredit").value.trim(); analyze(a); await saveRecord(a); renderAnalysis(a); renderCompare(); };
  $("#iv-seladd").onclick = async () => {
    const sel = getSelection(), t = sel && $("#iv-tr")?.contains(sel.anchorNode) ? sel.toString().trim() : "";
    if (!t) return alert("先用鼠标在转写文字里选中说错的那段。");
    if (await addWordDialog({ said: t })) { analyze(a); saveRecord(a); renderAnalysis(a); }
  };
  $("#iv-review").onclick = async () => {
    if (!a.transcript) return alert("没有回答文字，没法点评。");
    $("#iv-review").disabled = true;
    try {
      a.review = await requestReview({ question: cur.q, qid: cur.id, src: cur.src, transcript: a.transcript, duration: a.duration, typed: a.typed }, $("#iv-rv"));
      await saveRecord(a);
    } catch (e) { $("#iv-rv").innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    finally { const b = $("#iv-review"); if (b) b.disabled = false; }
  };
}
function renderAnalysis(a) {
  const fl = Object.entries(a.fillers).filter(([, n]) => n).map(([f, n]) => `${f}×${n}`).join("　") || "无";
  $("#iv-ana").innerHTML = `<div class="iv-stats"><div class="iv-stat">时长 <b>${a.duration}</b> 秒</div>
    <div class="iv-stat ${a.kono ? "warn" : ""}">「この」<b>${a.kono}</b> 次</div>
    <div class="iv-stat ${a.fillerTotal ? "warn" : ""}">填充词合计 <b>${a.fillerTotal}</b>（每分钟 ${perMin(a.fillerTotal, a.duration)}）</div>
    <div class="iv-stat" lang="ja">${esc(fl)}</div></div>
    <div class="iv-tr" id="iv-tr" lang="ja">${a.transcript ? highlight(a.transcript) : `<span class="hint">没有识别到文字</span>`}</div>${hitsHTML(a.errorHits)}`;
}
function renderCompare() {
  const box = $("#iv-cmp");
  if (attempts.length < 2) { box.innerHTML = ""; return; }
  const a = attempts[0], b = attempts.at(-1);
  const row = (name, x, y) => `<tr><td>${name}</td><td>${x}</td><td class="${x === y ? "" : Number(y) < Number(x) ? "better" : "worse"}">${y}</td></tr>`;
  box.innerHTML = `<div class="ivc"><h2>第 1 次 vs 第 ${b.attempt} 次</h2><table class="cmp"><tr><th></th><th>第 1 次</th><th>第 ${b.attempt} 次</th></tr>
    ${row("「この」", a.kono, b.kono)}${row("填充词合计", a.fillerTotal, b.fillerTotal)}${row("填充词 / 分钟", perMin(a.fillerTotal, a.duration), perMin(b.fillerTotal, b.duration))}
    ${row("错词命中", a.errorHits.length, b.errorHits.length)}<tr><td>时长</td><td>${a.duration} 秒</td><td>${b.duration} 秒</td></tr>
    ${a.review?.score != null && b.review?.score != null ? `<tr><td>AI 分数</td><td>${a.review.score}</td><td class="${b.review.score > a.review.score ? "better" : b.review.score < a.review.score ? "worse" : ""}">${b.review.score}</td></tr>` : ""}</table></div>`;
}

// ---------- AI 点评：拆成 3 份同时请求（a 分数结论 / b 用词 / c 出处・书类・示范回答），先好先显示 ----------
async function requestReview({ question, qid, src, transcript, duration, typed }, box) {
  const stop = waiting(box, "Claude 正在点评");
  const merged = {}, errors = [], t0 = Date.now();
  let card = null, pending = 3;
  const draw = () => {
    const c = reviewCard(merged, Date.now() - t0, 3 - pending);
    if (card?.isConnected) card.replaceWith(c); else { stop(); box.innerHTML = ""; box.append(c); }
    card = c;
  };
  await Promise.all(["a", "b", "c"].map(async (part) => {
    const r = await call("review", { part, school: sid, question, qid, src, transcript, durationSec: duration, typed });
    pending--;
    if (r.ok) Object.assign(merged, r.review); else errors.push(r.error);
    if (Object.keys(merged).length) draw();
  }));
  stop();
  if (!Object.keys(merged).length) throw new Error(errors[0] || "点评失败");
  if (errors.length) card.insertAdjacentHTML("beforeend", `<div class="errbox">有一部分没有生成：${esc(errors[0])}</div>`);
  renderCompare();
  return merged;
}
const VCLS = { "合格": "ok", "通过": "ok", "勉强": "mid", "悬": "mid", "不合格": "ng", "不通过": "ng" };
function verdictBlock({ score, pass_rate, verdict, verdict_zh }) {
  if (score == null && pass_rate == null) return "";
  const cls = VCLS[verdict] || (score >= 75 ? "ok" : score >= 60 ? "mid" : "ng");
  return `<div class="iv-verdict ${cls}">
    ${score != null ? `<div class="num"><b>${esc(score)}</b><span>分</span><small>${pass_rate != null ? "本场质量" : "这道题"}</small></div>` : ""}
    ${pass_rate != null ? `<div class="num"><b>${esc(pass_rate)}</b><span>%</span><small>合格概率</small></div>` : ""}
    <div class="vtext"><div class="badge">${esc(verdict || "")}</div><div>${esc(verdict_zh || "")}</div></div></div>`;
}
function reviewCard(v, ms, done = 3) {
  const fs = v.first_sentence || {}, ko = v.kono || {}, ll = v.links_to_law || {}, vd = v.vs_docs || {}, sf = v.src_fit || {};
  const yes = (b, t, f) => b ? `<span class="ok">✓ ${t}</span>` : `<span class="ng">✗ ${f}</span>`;
  const list = (arr) => (arr || []).length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  const known = new Set(D.errorWords.map((e) => errKey(e.said)));
  const errs = (v.errors || []).map((e) => ({ said: e.said, correct: e.correct, note: e.explain_zh }));
  const news = (v.new_error_words || []).filter((w) => w.said && !known.has(errKey(w.said)));
  const div = document.createElement("div");
  div.className = "ivc";
  div.innerHTML = `<h2>Claude 的点评 <span class="hint">${ms ? Math.round(ms / 1000) + " 秒" : ""}${done < 3 ? `　还有 ${3 - done} 部分在写…` : ""}</span></h2>
    ${verdictBlock(v)}<p>${esc(v.overall_zh || "")}</p>
    ${v.first_sentence ? `<h3>第一句是不是结论　${yes(fs.is_conclusion, "是结论", "不是结论")}</h3><div class="hint">你说的：${ja(fs.text || "")}</div><p>${esc(fs.comment_zh || "")}</p>${fs.better_ja ? `<div class="jabox" lang="ja">${esc(fs.better_ja)}</div>` : ""}` : ""}
    ${v.src_fit ? `<h3>有没有回应官方考察点　${yes(sf.ok, "回应到了", "没回应到")}</h3><p>${esc(sf.comment_zh || "")}</p>` : ""}
    ${v.links_to_law ? `<h3>落到法曹・本校上了吗　${yes(ll.ok, "落到了", "没落到")}</h3><p>${esc(ll.comment_zh || "")}</p>` : ""}
    ${v.vs_docs ? `<h3>和我的书类对照</h3>${(vd.covered || []).length ? `<div class="ok">说到了：</div>${list(vd.covered)}` : ""}${(vd.missing || []).length ? `<div class="ng">漏掉了：</div>${list(vd.missing)}` : ""}${(vd.contradict || []).length ? `<div class="ng">和书类矛盾：</div>${list(vd.contradict)}` : ""}<p>${esc(vd.comment_zh || "")}</p>` : ""}
    ${v.errors ? `<h3>用词和语法</h3>${errs.map((e, i) => `<div class="err"><span class="said" lang="ja">${esc(e.said)}</span> → <span class="corr" lang="ja">${esc(e.correct)}</span><button class="ivmini" data-addw="e${i}">加入错词表</button><div>${esc(e.note)}</div></div>`).join("") || "<p>没有明显错误</p>"}` : ""}
    ${v.kono ? `<h3>「この」：填充 ${ko.filler ?? "?"} 次 / 正常用法 ${ko.normal ?? "?"} 次</h3><p>${esc(ko.comment_zh || "")}</p>` : ""}
    ${v.model_answer_ja ? `<h3>示范回答 <span class="hint">（只用你书类和回答里的事实；「（…）」是要你自己填的地方）</span></h3><div class="jabox" lang="ja">${esc(v.model_answer_ja)}</div>` : ""}
    ${news.length ? `<h3>建议加入错词表</h3>${news.map((w, i) => `<div class="hit">${ja(w.said)} → ${ja(w.correct)} <span class="hint">${esc(w.note || "")}</span><button class="ivmini" data-addw="n${i}">加入</button></div>`).join("")}` : ""}`;
  bindAdd(div, Object.fromEntries([...errs.map((e, i) => ["e" + i, e]), ...news.map((w, i) => ["n" + i, w])]));
  return div;
}

// ======================================================================
// 模拟面试
// ======================================================================
let M = null;   // 进行中的面试
let RM = null;  // 会议室 DOM
const ACKS = ["はい、ありがとうございます。", "なるほど、分かりました。", "はい、分かりました。", "なるほど。", "そうですか。"];
const ack = () => ACKS[Math.floor(Math.random() * ACKS.length)];
const SORRY = "すみません、うまく聞き取れませんでしたので、もう一度お願いできますか。";
async function viewMock(box) {
  const s = schoolObj(), D0 = myDocs();
  let exams = [];
  try { const r = await H.api(`${API}exams?s=${encodeURIComponent(sid)}`); exams = r.items || []; } catch {}
  const defMin = sid === "chiba" || sid === "kobe" ? 15 : sid === "hosei" || sid === "kanazawa" ? 10 : 15;
  box.innerHTML = `<div class="prejoin">
    <div class="ivc"><h2>这场面试</h2>
      <p><b>${esc(s.fullName || s.name)}</b> ${sid === "tsukuba" ? "口述試験" : "面接"}${s.hasIv ? "" : `　<span class="ng">（该校未修一般选拔没有面试，这里只作书类深挖练习）</span>`}</p>
      <p class="hint">面试官只按上面「官方记载」里写的考察点来问；每个问题会标出依据的官方原文，没有依据的标成「AI 追问」。面试官人数、时长、口吻是练习设定（各校大多没公开）。</p>
      <h3>面试官会读到的书类</h3>
      ${D0.length ? `<ul>${D0.map((d) => `<li>《${esc(d.title)}》${d.limit ? `（${d.limit} 字以内）` : ""} <span class="hint">${d.chars} 字・第 ${d.n} 版</span></li>`).join("")}</ul>` : `<p class="hint">还没有。面试官会从你的回答里问经历；建议先 <a class="link" href="#/m/prep/doc">在「书类」写好志望理由书／出願者調書</a>。</p>`}
      ${exams.length ? `<h3>例题（可选）</h3><p class="hint">${sid === "tsukuba" ? "筑波官方：「例題を用いた質疑応答を含む場合あり」。" : ""}例题只用公开真题的课题文，不编假想事案。开始后在会议室点「例题」看全文，面试中段面试官会要你说明要旨并追问。</p>` : ""}
    </div>
    <div class="ivc"><h2 lang="ja">面接に参加する</h2>
      <div class="two"><label class="field"><span>面试官人数（自选）</span><select id="mk-panel"><option value="2">2 位（主査・副査）</option><option value="1">1 位</option></select></label>
      <label class="field"><span>时长</span><select id="mk-min">${[10, 15, 20, 30].map((n) => `<option value="${n}" ${n === defMin ? "selected" : ""}>${n} 分钟</option>`).join("")}</select></label></div>
      <div class="two"><label class="field"><span>说完的判断</span><select id="mk-sil"><option value="2">停顿 2 秒</option><option value="3" selected>停顿 3 秒</option><option value="4">停顿 4 秒</option><option value="0">只用空格键</option></select></label>
      ${exams.length ? `<label class="field"><span>例题</span><select id="mk-exam"><option value="">不用例题</option>${exams.map((x) => `<option value="${x.id}">${esc(x.title)}${x.masked ? "（课题文部分非公开）" : ""}</option>`).join("")}</select></label>` : "<span></span>"}</div>
      <div class="field"><span>面试类型</span><div class="radio">
        <label><input type="radio" name="mk-style" value="mix" checked> <b>综合</b><small>志望动机・经历・书类，可在中段加例题</small></label>
        <label><input type="radio" name="mk-style" value="docs"> <b>A 书类深挖</b><small>面试官逐条拿你的书类追问「具体是？为什么？结果？和法曹的关系？」，约 8 问</small></label>
        <label><input type="radio" name="mk-style" value="read" ${exams.some((e) => !e.masked) ? "" : "disabled"}> <b>B 读文口述</b><small>先限时读一篇公开真题的课题文，再连续口头试问（要旨→立场→反论→法曹）${exams.some((e) => !e.masked) ? "" : "（这所学校没有公开了课题文的真题）"}</small></label></div></div>
      <div class="two" id="mk-readopt" hidden><label class="field"><span>阅读时间（练习设定）</span><select id="mk-readmin">${[5, 8, 10, 15].map((n) => `<option value="${n}" ${n === 10 ? "selected" : ""}>${n} 分钟</option>`).join("")}</select></label>
        <label class="chk" style="align-self:end"><input type="checkbox" id="mk-see" checked> 口述时可以看课题文和笔记</label></div>
      <div class="field"><span>模式</span><div class="radio">
        <label><input type="radio" name="mk-mode" value="full" checked> <b>完整面试</b><small>中途不点评，结束出报告</small></label>
        <label><input type="radio" name="mk-mode" value="step"> <b>逐题模式</b><small>每答完一题马上点评</small></label></div></div>
      <label class="field"><span>面试官的语速</span><select id="mk-rate"><option value="-30">慢（0.7×）</option><option value="-15">稍慢（0.85×）</option><option value="0">常速，和真实面试一样</option></select></label>
      <label class="chk"><input type="checkbox" id="mk-cc"> 显示面试官的字幕（不勾 = 只听声音，和真实面试一样）</label>
      <p class="hint">语速和字幕按你在「单题练习」的听力台阶（现在：${HEAR[hear().step][0]}）先选好了，可以改。</p>
      <label class="chk"><input type="checkbox" id="mk-typed" ${SR || whisperOn() ? "" : "checked"}> 打字回答${SR || whisperOn() ? "（没有麦克风时用）" : "（这个浏览器没有语音识别、本机 Whisper 也没开，请用 Chrome）"}</label>
      <div class="ivrow"><button class="b pri big" id="mk-start">开始面试</button></div>
      <p class="hint">面试官说完就直接开始录音；你说完停下来，面试官先附和一句再接着问。随时按<b>空格键</b>结束这次回答。声音：主査 Keita（男）、副査 Nanami（女）。</p>
    </div></div><div id="iv-report"></div>`;
  $("#mk-panel").value = pref("ivPanel", "2");
  $("#mk-rate").value = { 1: "-30", 2: "-15", 3: "0" }[hear().step]; $("#mk-cc").checked = HEAR[hear().step][2];
  const styleOf = () => $("input[name=mk-style]:checked").value;
  // 读文口述只能用公开了课题文的题（著作权遮蔽的只有设问和出处，读不了）
  const onStyle = () => {
    const rd = styleOf() === "read", sel = $("#mk-exam");
    $("#mk-readopt").hidden = !rd;
    if (sel) for (const o of sel.options) { const x = exams.find((e) => e.id === o.value); o.disabled = rd && (!x || !!x.masked); }
    if (rd && sel && (!sel.value || sel.selectedOptions[0]?.disabled)) sel.value = exams.find((e) => !e.masked)?.id || "";
  };
  box.querySelectorAll("input[name=mk-style]").forEach((r) => (r.onchange = onStyle));
  $("#mk-start").onclick = async () => {
    const typed = $("#mk-typed").checked, style = styleOf();
    if (style === "docs" && !D0.length) return alert("「A 书类深挖」要先在「书类」写好至少一份（面试官只问你书类里写的内容）。");
    if (style === "read" && !$("#mk-exam")?.value) return alert("「B 读文口述」要先在右边「例题」里选一篇课题文。");
    if (!typed) try { await getMic(); } catch (e) { return alert(e.message); }
    setPref("ivPanel", $("#mk-panel").value);
    let exam = null;
    const eid = $("#mk-exam")?.value;
    if (eid) { const r = await call(`exam/${eid}`); if (r.ok) exam = r; else return alert(r.error); }
    const o = { panel: +$("#mk-panel").value, minutes: +$("#mk-min").value, silence: +$("#mk-sil").value,
      mode: $("input[name=mk-mode]:checked").value, cc: $("#mk-cc").checked, rate: +$("#mk-rate").value, typed, exam, style, canSee: style !== "read" || $("#mk-see").checked };
    if (style === "read") o.memo = await readPhase(box, exam, +$("#mk-readmin").value);
    if (o.memo === ABORT) return viewMock(box);
    startMock(o);
  };
}
// 模式 B：限时读课题文（可写笔记）→ 读完或时间到 → 进会议室口述。课题文只用公开真题（data/mishu/local/essays/）。
function readPhase(box, exam, min) {
  return new Promise((resolve) => {
    const n = [...String(exam.text || "").replace(/\s/g, "")].length, end = Date.now() + min * 60e3;
    box.innerHTML = `<div class="ivc iv-readp"><div class="ivrow"><h2 style="margin:0" lang="ja">${esc(exam.title)}</h2><span class="sp"></span><span class="iv-rdt">${min}:00</span></div>
      <p class="hint">${n} 字。读完以后面试官会先请你用 1 分钟说明要旨，再问你的立场、理由和对反论的回应。可以在下面记笔记（${exam.masked ? esc(exam.maskNote || "课题文部分非公开") + "；" : ""}${exam.ocr ? "OCR 文字，可能有错字；" : ""}阅读时间是练习设定，不是学校公布的）。</p>
      <div class="exam" lang="ja">${esc(exam.text)}</div>
      <textarea id="iv-rmemo" rows="5" lang="ja" placeholder="笔记：要旨・筆者の主張・自分の立場と理由・予想される反論"></textarea>
      <div class="ivrow"><button class="b" id="iv-rback">取消</button><span class="sp"></span><button class="b pri big" id="iv-rgo">读完了，开始口述</button></div></div>`;
    const tick = setInterval(() => {
      const left = Math.max(0, Math.round((end - Date.now()) / 1000)), el = $(".iv-rdt", box);
      if (el) { el.textContent = mmss(left); el.classList.toggle("late", left <= 60); }
      if (!el || left <= 0) done($("#iv-rmemo")?.value || "");
    }, 500);
    const done = (v) => { clearInterval(tick); resolve(v); };
    $("#iv-rgo").onclick = () => done($("#iv-rmemo").value);
    $("#iv-rback").onclick = () => done(ABORT);
    X.onLeave(() => clearInterval(tick));
  });
}
const WHO = { A: ["主査", "主", "ja-JP-KeitaNeural"], B: ["副査", "副", "ja-JP-NanamiNeural"] };
function startMock(o) {
  const s = schoolObj();
  M = { id: newId("iv"), type: "interview", date: new Date().toISOString(), school: sid, schoolName: s.name, ...o, turns: [], t0: Date.now(), done: false, lastSay: "", lastWho: "A" };
  openRoom();
  for (const x of [...ACKS, SORRY]) for (const w of o.panel === 2 ? ["A", "B"] : ["A"]) prefetch(x, WHO[w][2], o.rate || 0);
  mNext();
}
function openRoom() {
  closeRoom();
  const two = M.panel === 2;
  const tile = (w) => `<div class="tile" data-w="${w}"><div class="av ${w === "B" ? "b" : ""}">${WHO[w][1]}</div><div class="tstat"></div>
    <button class="treplay" title="再听一次">${ICON.replay}</button><div class="tname" lang="ja">${esc(M.schoolName)}　${WHO[w][0]}</div></div>`;
  RM = document.createElement("div");
  RM.className = "iv-room";
  RM.innerHTML = `<div class="rtop"><div><span class="recb"><i></i>REC</span><b lang="ja">${esc(M.schoolName)}　${M.school === "tsukuba" ? "口述試験" : "面接"}</b>　${M.style === "read" ? "读文口述" : M.style === "docs" ? "书类深挖" : M.mode === "step" ? "逐题模式" : "完整面试"}${M.style === "read" ? "" : M.exam ? "・含例题" : ""}</div>
      <div><span class="el">0:00</span> / ${M.minutes}:00</div><div class="r">只在本机，不上传录像</div></div>
    <div class="rbody"><div class="stage">
        <div class="tiles" style="--n:${two ? 3 : 2}">${tile("A")}${two ? tile("B") : ""}
          <div class="tile me"><video autoplay muted playsinline hidden></video><div class="av me">あなた</div><div class="tname">${ICON.mic.replace("<svg", '<svg style="width:14px;height:14px;vertical-align:-2px"')} <span lang="ja">あなた</span></div></div></div>
        <div class="cap off" lang="ja"></div><div class="rrec"></div>
        <div class="acts"><button class="b pri ans" hidden>开始回答（麦克风出错时用）</button><button class="b pri nxt" hidden>下一题</button></div></div>
      <aside class="panel off" data-p="log"><div class="phead"><span>对话记录</span><button class="x" title="关闭">✕</button></div><div class="pbody log iv"></div></aside>
      ${M.exam && M.canSee !== false ? `<aside class="panel off" data-p="exam"><div class="phead"><span lang="ja">例題：${esc(M.exam.title)}</span><button class="x">✕</button></div><div class="pbody"><div class="hint">${M.exam.masked ? esc(M.exam.maskNote || "课题文部分非公开") : ""}${M.exam.ocr ? "（OCR 文字，可能有错字）" : ""}</div><div class="exam" lang="ja">${esc(M.exam.text)}</div>${M.memo ? `<div class="hint">你的笔记</div><div class="exam" lang="ja">${esc(M.memo)}</div>` : ""}</div></aside>` : ""}
    </div>
    <div class="rbar"><div class="side"><span class="ivctl static mic">${ICON.mic}<span>麦克风</span></span></div>
      <div class="mid"><button class="ivctl cc">${ICON.cc}<span>字幕</span></button><button class="ivctl lg">${ICON.chat}<span>记录</span></button>
        ${M.exam && M.canSee !== false ? `<button class="ivctl ex">${ICON.doc}<span>${M.style === "read" ? "课题文" : "例题"}</span></button>` : ""}<button class="ivctl cam">${ICON.video}<span>摄像头</span></button></div>
      <div class="side r"><button class="leave">结束面试</button></div></div>`;
  document.body.append(RM);
  document.body.classList.add("iv-in-room");
  RM.room = {
    micOn: (on) => $(".ivctl.mic", RM)?.classList.toggle("live", on),
    meSpeaking: (on) => $(".tile.me", RM)?.classList.toggle("speaking", on),
  };
  const panel = (k, show) => { $$(".panel", RM).forEach((p) => p.classList.toggle("off", p.dataset.p !== k || !show)); $(".ivctl.lg", RM).classList.toggle("on", k === "log" && show); $(".ivctl.ex", RM)?.classList.toggle("on", k === "exam" && show); };
  RM.panel = panel;
  $(".ivctl.cc", RM).onclick = () => { M.cc = !M.cc; setCaption(); };
  $(".ivctl.lg", RM).onclick = () => panel("log", $('[data-p="log"]', RM).classList.contains("off"));
  if (M.exam) $(".ivctl.ex", RM).onclick = () => panel("exam", $('[data-p="exam"]', RM).classList.contains("off"));
  $$(".panel .x", RM).forEach((b) => (b.onclick = () => panel("", false)));
  $(".ivctl.cam", RM).onclick = () => setCam(!cam);
  $$(".treplay", RM).forEach((b) => (b.onclick = () => { if (M?.lastSay) mSpeak(M.lastSay, M.lastWho); }));
  $(".leave", RM).onclick = () => { if (confirm("结束面试并生成报告？")) mFinish(); };
  $(".nxt", RM).onclick = () => mNext();
  $(".ans", RM).onclick = () => mAnswer();
  clearInterval(M.timer);
  M.timer = setInterval(() => { const e = $(".el", RM || document.createElement("i")); if (e && M) e.textContent = mmss((Date.now() - M.t0) / 1000); }, 1000);
  setCaption();
  if (M.exam) panel("exam", true); // 有例题：开场先让你读
}
function closeRoom() {
  if (RM) { RM.remove(); RM = null; }
  document.body.classList.remove("iv-in-room");
  if (M) clearInterval(M.timer);
}
function setCaption(text = M?.lastSay || "") {
  if (!RM) return;
  const c = $(".cap", RM);
  c.textContent = text; c.classList.toggle("off", !(M?.cc && text));
  $(".ivctl.cc", RM).classList.toggle("on", !!M?.cc);
}
function mStatus(t, w = "A") { if (!RM) return; $$(".tstat", RM).forEach((e) => (e.textContent = e.closest(".tile").dataset.w === w ? t : "")); }
async function mSpeak(text, who = "A", btn) {
  if (!RM) return false;
  M.lastSay = text; M.lastWho = who;
  setCaption(text);
  const tile = $(`.tile[data-w="${who}"]`, RM) || $(`.tile[data-w="A"]`, RM);
  tile.classList.add("speaking");
  const ok = await playTTS(text, WHO[who]?.[2] || WHO.A[2], M.rate || 0, btn);
  tile?.classList.remove("speaking");
  return ok;
}
const elapsed = () => (Date.now() - M.t0) / 1000;
// 面试官的依据：在官方原文里逐字找得到才标「官方依据」
function basisOk(b) {
  if (!b || b.length < 4) return false;
  const s = schoolObj();
  const texts = s.id === "_generic" ? D.schools.map((x) => x.interview) : [s.interview, s.persona, s.documents, s.weights, s.schedule];
  return texts.some((t) => t && t.includes(b));
}
function bubble(t) {
  const d = document.createElement("div");
  d.className = "bub " + t.role;
  if (t.role === "i") {
    const show = !!M?.cc;
    const label = t.kind === "followup" || t.kind === "exam-followup" ? `<span class="iv-tag ai">AI 追问</span>`
      : t.kind === "exam" || (t.kind === "exam-followup" && M?.style === "read") ? `<span class="iv-tag">${M?.style === "read" ? "课题文" : "例题"}</span>` : basisOk(t.basis) ? `<span class="iv-tag ok">依据官方原文</span>` : t.kind === "question" ? `<span class="iv-tag ai">AI 提问</span>` : "";
    d.innerHTML = `<div class="ivwho">${M.panel === 2 ? WHO[t.who]?.[0] || "面接官" : "面接官"} ${label}<button class="lnk rp">再听</button><button class="lnk sb">${show ? "隐藏字幕" : "字幕"}</button></div>
      <div class="ivsubs" ${show ? "" : "hidden"}><div lang="ja">${esc(t.text)}</div>${basisOk(t.basis) ? `<div class="ivwhy">依据：<q lang="ja">${esc(t.basis)}</q></div>` : ""}${t.intent ? `<div class="ivwhy">想考察：${esc(t.intent)}</div>` : ""}</div>`;
    const sb = $(".sb", d), box = $(".ivsubs", d);
    sb.onclick = () => { box.hidden = !box.hidden; sb.textContent = box.hidden ? "字幕" : "隐藏字幕"; };
    $(".rp", d).onclick = () => mSpeak(t.text, t.who);
  } else {
    d.innerHTML = `<div class="ivwho">你${t.typed ? "（打字）" : ""}</div><div lang="ja">${t.text ? highlight(t.text) : "（没有识别到文字）"}</div>
      <div class="ivmeta">${t.dur} 秒　「この」${t.kono}　填充词 ${t.fillerTotal}${t.errorHits?.length ? "　错词 " + t.errorHits.length : ""}</div>
      ${t.audioUrl ? `<audio controls src="${t.audioUrl}"></audio>` : ""}${hitsHTML(t.errorHits)}`;
  }
  const log = $(".log", RM);
  log.append(d);
  d.scrollIntoView({ block: "end" });
  return d;
}
// 面试官问 → 自动录音 → 停顿结束 → 附和 + 下一句
async function mNext(ackText = "") {
  if (!M || M.done || !RM) return;
  $(".ans", RM).hidden = true; $(".nxt", RM).hidden = true;
  const req = call("next", { school: M.school, minutes: M.minutes, elapsedSec: elapsed(), panel: M.panel, exam: M.exam ? { id: M.exam.id, title: M.exam.title } : null, style: M.style || "mix",
    turns: M.turns.map(({ role, text, who, kind }) => ({ role, text, who, kind })) });
  if (ackText) await mSpeak(ackText, M.lastWho);
  if (!M || M.done || !RM) return;
  const t1 = Date.now(), tm = setInterval(() => mStatus(`考虑中… ${Math.floor((Date.now() - t1) / 1000)} 秒`, M?.lastWho || "A"), 1000);
  const r = await req;
  clearInterval(tm); mStatus("");
  if (!M || M.done || !RM) return;
  if (!r.ok) {
    $(".rrec", RM).innerHTML = `<div class="errbox">${esc(r.error)}</div>`;
    const n = $(".nxt", RM); n.hidden = false; n.textContent = "重试"; n.onclick = () => { n.textContent = "下一题"; n.onclick = () => mNext(); mNext(); };
    return;
  }
  $(".rrec", RM).innerHTML = "";
  const d = r.data || {};
  const t = { role: "i", text: String(d.say || ""), who: d.who === "B" && M.panel === 2 ? "B" : "A", kind: d.kind || "question", basis: d.basis || "", intent: d.intent_zh || "" };
  M.turns.push(t);
  const el = bubble(t);
  const ok = await mSpeak(t.text, t.who);
  if (!ok && el?.isConnected) { $(".ivsubs", el).hidden = false; $(".sb", el).textContent = "隐藏字幕"; M.cc = true; setCaption(); } // 声音没放出来：直接给字幕
  if (!M || M.done) return;
  if (t.kind === "end") return mFinish();
  mAnswer();
}
async function mAnswer() {
  if (!M || M.done || !RM) return;
  $(".ans", RM).hidden = true;
  stopAudio();
  let r;
  try { r = await recordAnswer($(".rrec", RM), { limit: 180, think: 0, silence: M.silence, typed: M.typed, room: RM.room, whisperWait: 20000 }); }
  catch (e) { if (e.message === ABORT) return; alert(e.message); if (RM) $(".ans", RM).hidden = false; return; }
  if (!M || M.done) return;
  if (!r.text) { // 没听到：像真人一样请你再说一次
    await mSpeak(SORRY, M.lastWho);
    if (M && !M.done) mAnswer();
    return;
  }
  const q = [...M.turns].reverse().find((x) => x.role === "i");
  const t = analyze({ role: "c", text: r.text, transcript: r.text, dur: r.duration, audioUrl: r.audioUrl, typed: !!r.typed, via: r.via || "" });
  M.turns.push(t);
  const el = bubble(t);
  // 每个回答也记一条（「この」曲线包括模拟面试）
  const rec = { id: newId("a"), type: "answer", date: new Date().toISOString(), school: M.school, cat: "模拟面试", question: q?.text || "", attempt: 1,
    duration: r.duration, transcript: r.text, fillers: t.fillers, fillerTotal: t.fillerTotal, kono: t.kono, errorHits: t.errorHits, typed: !!r.typed, mock: M.id };
  saveRecord(rec); bumpStat(rec);
  if (M.mode === "step") {
    const box = document.createElement("div");
    el.after(box);
    RM.panel("log", true);
    $(".rrec", RM).innerHTML = `<div class="hint">点评在右边的记录栏。看完点「下一题」。</div>`;
    try {
      const v = await requestReview({ question: q?.text || "", src: q?.basis && basisOk(q.basis) ? { text: q.basis, schoolName: M.schoolName, fieldName: "官方记载" } : { note: "模拟面试中 AI 面试官的提问" }, transcript: r.text, duration: r.duration, typed: r.typed }, box);
      rec.review = v; saveRecord(rec);
    } catch (e) { box.innerHTML = `<div class="errbox">${esc(e.message)}</div>`; }
    if (RM) $(".nxt", RM).hidden = false;
  } else mNext(ack());
}
async function mFinish() {
  if (!M || M.done) return;
  M.done = true;
  REC?.abort(); stopAudio();
  const rec = { id: M.id, type: "interview", date: M.date, school: M.school, schoolName: M.schoolName, minutes: M.minutes, panel: M.panel, mode: M.mode, style: M.style || "mix",
    exam: M.exam ? { id: M.exam.id, title: M.exam.title } : null, elapsed: Math.round(elapsed()), turns: M.turns.map(({ audioUrl, ...t }) => t) };
  const answered = rec.turns.filter((t) => t.role === "c" && t.text).length;
  if (!answered) { mStatus("还没有回答任何问题，没有报告。"); setTimeout(() => { closeRoom(); setCam(false); M = null; }, 1500); return; }
  let stopW = null;
  if (RM) { $(".ans", RM).hidden = true; $(".nxt", RM).hidden = true; stopW = waiting($(".rrec", RM), "Claude 正在写面试报告"); }
  const r = await call("report", { school: rec.school, minutes: rec.minutes, panel: rec.panel, exam: rec.exam, style: rec.style,
    turns: rec.turns.map(({ role, text, who, dur, fillerTotal, kono }) => ({ role, text, who, dur, fillerTotal, kono })) });
  stopW?.();
  if (r.ok) rec.report = r.data;
  await saveRecord(rec);
  closeRoom(); setCam(false);
  const box = $("#iv-report");
  if (box) {
    box.innerHTML = "";
    box.append(r.ok ? reportCard(rec) : Object.assign(document.createElement("div"), { className: "errbox", textContent: `报告没有生成：${r.error}（面试记录已保存，可以在「记录」里看）` }));
    box.scrollIntoView({ behavior: "smooth" });
  } else X.toast(r.ok ? "面试报告已保存到「记录」" : "报告没有生成，面试记录已保存");
  M = null;
}
// 离开页面：不出报告，只把已经回答的部分存下来
function endRoomSilently() {
  M.done = true; clearInterval(M.timer);
  const turns = M.turns.map(({ audioUrl, ...t }) => t);
  if (turns.some((t) => t.role === "c" && t.text))
    saveRecord({ id: M.id, type: "interview", date: M.date, school: M.school, schoolName: M.schoolName, minutes: M.minutes, panel: M.panel, mode: M.mode,
      exam: M.exam ? { id: M.exam.id, title: M.exam.title } : null, elapsed: Math.round(elapsed()), turns, aborted: true });
  M = null;
}
function reportCard(rec) {
  const v = rec.report || {}, cs = rec.turns.filter((t) => t.role === "c");
  const sum = (k) => cs.reduce((a, t) => a + (t[k] || 0), 0), secs = sum("dur");
  const known = new Set(D.errorWords.map((e) => errKey(e.said)));
  const news = (v.new_error_words || []).filter((w) => w.said && !known.has(errKey(w.said)));
  const div = document.createElement("div");
  div.className = "ivc";
  div.innerHTML = `<h2>面试报告　${esc(rec.schoolName || rec.school)}　<span class="hint">${ldt(rec.date)}　${mmss(rec.elapsed || 0)}${rec.exam ? `　例题：${esc(rec.exam.title)}` : ""}</span></h2>
    ${verdictBlock(v)}
    <div class="iv-stats"><div class="iv-stat">回答 <b>${cs.length}</b> 次，共 ${secs} 秒</div>
      <div class="iv-stat warn">「この」<b>${sum("kono")}</b>（每分钟 ${perMin(sum("kono"), secs)}）</div>
      <div class="iv-stat warn">填充词 <b>${sum("fillerTotal")}</b>（每分钟 ${perMin(sum("fillerTotal"), secs)}）</div></div>
    <h3>为什么是这个结果</h3><p>${esc(v.pass_zh || "")}</p>
    <div class="scores">${Object.entries(v.scores || {}).map(([k, n]) => `<span>${esc(k)}</span><div class="sbar"><div style="width:${(Number(n) || 0) * 20}%"></div></div><b>${esc(n)}</b>`).join("")}</div>
    <h3 class="ok">做得好的</h3><ul>${(v.good_zh || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3 class="ng">下次最该改的</h3><ol>${(v.top_fixes_zh || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>
    <h3>逐题点评</h3>${(v.answers || []).map((a) => `<div class="err"><div lang="ja"><b>${esc(a.q)}</b></div><div>${esc(a.comment_zh)}</div>${a.better_ja ? `<div class="jabox" lang="ja">${esc(a.better_ja)}</div>` : ""}</div>`).join("")}
    ${news.length ? `<h3>建议加入错词表</h3>${news.map((w, i) => `<div class="hit">${ja(w.said)} → ${ja(w.correct)} <span class="hint">${esc(w.note || "")}</span><button class="ivmini" data-addw="${i}">加入</button></div>`).join("")}` : ""}
    <details><summary class="hint">面试全文</summary>${rec.turns.map((t) => `<p><b>${t.role === "i" ? (rec.panel === 2 ? WHO[t.who]?.[0] || "面接官" : "面接官") : "你"}：</b>${ja(t.text)}</p>`).join("")}</details>`;
  bindAdd(div, news);
  return div;
}
// 摄像头：只在本机显示自己的画面，不录像、不上传
let cam = null;
async function setCam(on) {
  if (on && !cam) { try { cam = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } }); } catch { alert("没有拿到摄像头权限。"); on = false; } }
  if (!on && cam) { cam.getTracks().forEach((t) => t.stop()); cam = null; }
  if (!RM) return;
  const v = $(".tile.me video", RM);
  v.srcObject = cam; v.hidden = !cam; $(".tile.me .av", RM).hidden = !!cam;
  $(".ivctl.cam", RM).classList.toggle("on", !!cam);
}

// ======================================================================
// 题库・出处
// ======================================================================
async function viewBank(box) {
  const B = await bankOf(sid, true), s = schoolObj();
  const cats = [...new Set(B.questions.map((q) => q.cat))];
  box.innerHTML = `<div class="ivc"><h2>${esc(s.name)} 的题（${B.questions.length}）</h2>
      <p class="hint">「官方原文」＝从 schools.json 的官方记载直接推出来的题，出处已逐字核对；「AI 推导」＝AI 按官方原文出的题，服务器逐字核对过出处才收；「自己加的」＝你自己补的题（要写出处）。没有出处的“典型题”一律不放。</p>
      ${B.dropped?.length ? `<div class="errbox">有 ${B.dropped.length} 道种子题的出处在 schools.json 里对不上（学校资料更新过），已自动隐藏。</div>` : ""}
      ${cats.map((c) => { const items = B.questions.filter((q) => q.cat === c); return `<details class="grp" open><summary>${esc(c)}（${items.length}）</summary>${items.map((q) => `
        <div class="item"><div class="body"><div lang="ja">${esc(q.q)}</div><div class="sub">${srcLine(q)}</div>${q.why_zh ? `<div class="sub">${esc(q.why_zh)}</div>` : ""}</div>
        <a class="b" href="#/m/iv/practice/${esc(q.id)}" style="text-decoration:none;border:1px solid var(--line);border-radius:6px;padding:3px 10px;font-size:13px">练这题</a>
        ${q.kind !== "seed" ? `<button class="ivmini" data-del="${esc(q.id)}">删除</button>` : ""}</div>`).join("")}</details>`; }).join("")}</div>
    ${sid !== "_generic" ? `<div class="ivc"><h2>从官方原文推导更多题（AI）</h2>
      <p class="hint">AI 只读这所学校在 schools.json 里的官方记载${myDocs().length ? "和你的书类" : ""}，每道题必须引用原文片段；服务器逐字核对，对不上的直接丢掉。不出法律知识题，不出假想事案。</p>
      <div class="ivrow"><label>题数 <select id="bk-n"><option>4</option><option selected>6</option><option>10</option></select></label><button class="b pri" id="bk-gen">推导</button></div><div id="bk-out"></div></div>` : ""}
    <div class="ivc"><h2>自己加一道题</h2>
      <p class="hint">比如说明会上听到的、募集要项里写的、口コミ里实际被问过的。出处必填（网址、要项第几页、谁说的），以后能回头核对。</p>
      <div class="ivrow"><input id="bk-cat" placeholder="分类（如 志望動機）" style="width:140px"><input id="bk-q" lang="ja" placeholder="面试官的问题（日语）" style="flex:1"></div>
      <div class="ivrow"><input id="bk-src" placeholder="出处（必填）" style="flex:1"><button class="b pri" id="bk-add">加入</button></div></div>`;
  $$("[data-del]", box).forEach((b) => (b.onclick = async () => {
    if (!confirm("删除这道题？")) return;
    await call("bank", { action: "del", id: b.dataset.del }); viewBank(box);
  }));
  $("#bk-add").onclick = async () => {
    const r = await call("bank", { action: "add", school: sid, cat: $("#bk-cat").value, q: $("#bk-q").value, src: $("#bk-src").value });
    if (!r.ok) return alert(r.error);
    viewBank(box);
  };
  const g = $("#bk-gen");
  if (g) g.onclick = async () => {
    g.disabled = true;
    const stop = waiting($("#bk-out"), "Claude 正在读官方原文出题");
    const r = await call("gen", { school: sid, count: +$("#bk-n").value });
    stop();
    if (!r.ok) { $("#bk-out").innerHTML = `<div class="errbox">${esc(r.error)}</div>`; g.disabled = false; return; }
    BANK[sid] = null;
    await viewBank(box);
    $("#bk-out").innerHTML = `<div class="hit">新加 ${r.added.length} 题${r.dropped.length ? `，丢掉 ${r.dropped.length} 题（出处在原文里对不上或重复）` : ""}。</div>`;
  };
}

// ======================================================================
// 我的书类（只读原文；面试官和点评以它为事实）
// ======================================================================
const KINDS = [["shibo", "志望理由書"], ["chosho", "出願者調書"], ["jiko", "自己評価書・自己推薦書"], ["keireki", "履歴・職歴"], ["other", "其他"]];
async function viewDocs(box) {
  const r = await call("docs");
  const L = r.docs || [];
  const nm = (id) => id === "common" ? "通用（各校共用）" : D.schools.find((s) => s.id === id)?.name || id || "通用";
  // 书类只在一个地方写：「书类」工作台（#/m/prep/doc，AI 点评・提问・版本）。这里只读，面试官和点评以它为事实。
  box.innerHTML = `<div class="ivc"><h2>面试官会读到的书类（${L.length}）</h2>
      <p class="hint">书类在「书类」页里写和改（导入 docx、按字数写、AI 点评、版本记录）。这里列出的是每份的最新版：模拟面试时面试官按它提问，点评按它对照，示范回答只用它里面的事实。</p>
      <div class="ivrow"><a class="b pri" href="#/m/prep/doc">去「书类」写／改 →</a></div>
      ${L.length ? L.map((d) => `<div class="item"><div class="body"><b>${esc(d.title)}</b> <span class="iv-tag">${esc(nm(d.school))}</span>
        <div class="sub">${d.text.replace(/\s/g, "").length} 字${d.limit ? ` / 限 ${d.limit} 字` : ""}・第 ${d.n} 版</div>
        <details><summary class="hint">原文</summary><div class="jabox" lang="ja">${esc(d.text)}</div></details></div>
        <a class="b" href="#/m/prep/doc/${esc(d.id)}">去改</a></div>`).join("") : `<p class="hint">还没有。</p>`}</div>`;
}

// ======================================================================
// 错词表
// ======================================================================
function viewWords(box) {
  box.innerHTML = `<div class="ivc"><h2>填充词（转写里自动标红、计数）</h2><input id="wd-f" lang="ja" style="width:100%" value="${esc(D.fillers.join("、"))}"><div class="hint">用「、」隔开。改完点别处就保存。</div></div>
    <div class="ivc"><h2>错词表（${D.errorWords.length}）</h2><p class="hint">转写里出现就标黄，AI 点评会重点检查。</p>
      <div class="ivrow"><input id="wd-s" lang="ja" placeholder="说错的"><input id="wd-c" lang="ja" placeholder="正确说法"><input id="wd-n" placeholder="说明（可选）" style="flex:1"><button class="b pri" id="wd-add">加入</button></div>
      ${D.errorWords.map((e, i) => `<div class="item"><div class="body"><span class="ng" lang="ja" style="text-decoration:line-through">${esc(e.said)}</span> → <b lang="ja">${esc(e.correct)}</b>${e.note ? `<div class="sub">${esc(e.note)}</div>` : ""}</div><button class="ivmini" data-del="${i}">删除</button></div>`).join("")}</div>`;
  $("#wd-f").onchange = async () => { await saveWords({ fillers: $("#wd-f").value.split(/[、,，\s]+/).map((x) => x.trim()).filter(Boolean) }); X.toast("已保存"); };
  $("#wd-add").onclick = async () => {
    const w = { said: $("#wd-s").value.trim(), correct: $("#wd-c").value.trim(), note: $("#wd-n").value.trim() };
    if (!w.said || !w.correct) return;
    if (!D.errorWords.some((e) => errKey(e.said) === errKey(w.said))) await saveWords({ errorWords: [...D.errorWords, w] });
    viewWords(box);
  };
  $$("[data-del]", box).forEach((b) => (b.onclick = async () => { await saveWords({ errorWords: D.errorWords.filter((_, i) => i !== +b.dataset.del) }); viewWords(box); }));
}

// ======================================================================
// 记录：「この」每分钟曲线 + 历史
// ======================================================================
async function viewHistory(box) {
  box.innerHTML = `<div class="loading">载入中…</div>`;
  const r = await call("history");
  HIST = r.history || [];
  const ans = HIST.filter((h) => h.type === "answer" && h.duration > 5 && !h.typed);
  const days = {};
  for (const h of ans) { const d = ldt(h.date).slice(0, 10); (days[d] ||= { k: 0, f: 0, s: 0 }); days[d].k += h.kono || 0; days[d].f += h.fillerTotal || 0; days[d].s += h.duration; }
  const pts = Object.entries(days).sort().map(([d, v]) => ({ d, y: (v.k / v.s) * 60, f: (v.f / v.s) * 60 }));
  let chart = `<p class="hint">练习几次后这里会出现曲线。</p>`;
  if (pts.length) {
    const W = 780, Hh = 190, P = 30, max = Math.max(1, ...pts.map((p) => Math.max(p.y, p.f)));
    const x = (i) => P + (pts.length === 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (pts.length - 1));
    const y = (v) => Hh - P - (v / max) * (Hh - 2 * P);
    chart = `<svg class="iv-chart" viewBox="0 0 ${W} ${Hh}" width="100%"><line x1="${P}" y1="${Hh - P}" x2="${W - P}" y2="${Hh - P}" stroke="var(--line)"/>
      <polyline fill="none" stroke="var(--faint)" stroke-width="1.5" stroke-dasharray="4 3" points="${pts.map((p, i) => `${x(i)},${y(p.f)}`).join(" ")}"/>
      <polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${pts.map((p, i) => `${x(i)},${y(p.y)}`).join(" ")}"/>
      ${pts.map((p, i) => `<circle cx="${x(i)}" cy="${y(p.y)}" r="3.5" fill="var(--accent)"/><text x="${x(i)}" y="${y(p.y) - 8}" text-anchor="middle">${p.y.toFixed(1)}</text><text x="${x(i)}" y="${Hh - 10}" text-anchor="middle">${p.d.slice(5)}</text>`).join("")}</svg>
      <div class="hint">红线＝「この」每分钟；虚线＝全部填充词每分钟（只算语音回答，打字的不算）。</div>`;
  }
  const nm = (id) => id === "_generic" ? "共通" : D.schools.find((s) => s.id === id)?.name || id;
  box.innerHTML = `<div class="ivc"><h2>「この」每分钟</h2>${chart}</div>
    <div class="ivc"><h2>记录（${HIST.length}）</h2>${[...HIST].reverse().slice(0, 150).map((h) => h.type === "interview" ? `
      <div class="item"><div class="body"><span class="iv-tag">模拟面试</span>${esc(h.schoolName || nm(h.school))}　${h.minutes} 分钟${h.exam ? "・含例题" : ""}${h.aborted ? `　<span class="hint">（中途离开）</span>` : ""}
        <div class="sub">${ldt(h.date)}　回答 ${h.turns.filter((t) => t.role === "c").length} 次${h.report?.score != null ? `　<b>${h.report.score} 分・合格概率 ${h.report.pass_rate}%・${esc(h.report.verdict || "")}</b>` : ""}</div></div>
        ${h.report ? `<button class="b" data-rep="${esc(h.id)}">看报告</button>` : ""}</div>` : `
      <div class="item"><div class="body"><span class="iv-tag">${esc(nm(h.school))}・${esc(h.cat || "")}</span><span lang="ja">${esc(h.question)}</span> <span class="hint">第${h.attempt}次${h.typed ? "・打字" : ""}</span>
        <div class="sub">${ldt(h.date)}　${h.duration} 秒　「この」${h.kono}　填充词 ${h.fillerTotal}　错词 ${(h.errorHits || []).length}${h.review?.score != null ? `　<b>${h.review.score} 分・${esc(h.review.verdict || "")}</b>` : ""}</div>
        <div class="sub" lang="ja">${esc((h.transcript || "").slice(0, 120))}${(h.transcript || "").length > 120 ? "…" : ""}</div></div></div>`).join("") || `<p class="hint">还没有记录。</p>`}</div>`;
  $$("[data-rep]", box).forEach((b) => (b.onclick = () => { const rec = HIST.find((h) => h.id === b.dataset.rep); b.closest(".item").after(reportCard(rec)); b.remove(); }));
}
