// 未修（法科大学院・法学未修者コース）模块：顶栏双轨切换 + #/m 控制台 + #/m/go 传送带 + #/m/review 合并复习（封顶 15 条 / 15 分钟）。
// 学习顺序（2026-12-21 改订，docs/未修模块改造方案.md「〇」）：第 0 步看清目标 → 主线读写阶梯（mishutrain.js）→ 复习；
//   书类死线常驻；教养・真题工坊・逻辑是选修线，默认关。
// 学习记录全部放进 store.js 末尾追加的集合，键一律以「m:」开头（既修的按科目重置碰不到）：
//   mflow["m:cfg"]            = {lines:{train, essay, read, logic: {on, n}}}         各线开关和每日份量（不写死工作日/周末）
//   mflow["m:d:YYYY-MM-DD"]   = {rev, rms, train, essay, read, logic}                当天做了多少（复习条数・复习毫秒）
//   mflow["m:start"] / ["m:train"]                                                   第 0 步看过的日期 / 阶梯级别与过关次数
//   mlogic["m:q:<qid>"]       = {n, ok, last, pick, sec, tag, at}                    逻辑真题作答（tag = L1–L4 错因）
//   mread["m:u:<bid>/<uid>"]  = {step, res, ans, done}                              教养微单元进度
//   messay["m:e:<eid>"]       = {stage, sum, skel, aids}                             真题 4 阶工坊；["m:t:<L>:…"] 读写阶梯每次作答
//   mprep["m:chk:<id>"] / ["m:due:<school>"] / ["m:sch:<id>"]                      死线清单・出愿截止日・关注的学校
//   mrev["m:r:<kind>:<id>"]   = {kind, ref, due, iv, n, ...}                          复习（logic / read / card / mcard / rw / word / expr）
// 学习时长统一记进 S.days[今天]（热力图・学习地图都看这个）。
import { ENV, apiUrl, localProbe } from "./store.js?v=664c9675aa";
import { speak, stopSpeak } from "./speak.js?v=664c9675aa";
import { initMishuLogic, viewLogic, logicNext } from "./mishulogic.js?v=664c9675aa";
import { initMishuEssay, viewEssay, essayNext } from "./mishuessay.js?v=664c9675aa";
import { initMishuRead, viewRead, readNext, readAhead } from "./mishuread.js?v=664c9675aa";
import { initMishuPrep, viewPrep, deadlines } from "./mishuprep.js?v=664c9675aa";
import { initMishuIv, viewIv } from "./mishuiv.js?v=664c9675aa";
import { initMishuTrain, viewTrain, viewStart, trainNext, trainLevel, started, LEVELS, levelOf } from "./mishutrain.js?v=664c9675aa";

let X;
const CAP_N = 15, CAP_MS = 15 * 60e3;
// [键, 名字, 单位, 默认每日份量, 默认开, 说明]；顺序 = 「开始今天」推进的顺序
const LINES = [
  ["train", "读写阶梯（主线）", "题", 2, true, "由小到大：一句一句读懂 → 段落要旨 → 200 字要約 → 400/600 字要約 → 要約＋見解 → 全真"],
  ["essay", "真题工坊", "步", 1, false, "选修：任意真题走 4 阶（解剖 → 要約 → 骨架作答 → 双 AI 批改）"],
  ["read", "教养・精读", "节", 1, false, "选修：小论文对策书・《法哲学》精读（读前 → 精读：假名・点词・语法拆解 → 思维训练 → 论点卡/方法卡）"],
  ["logic", "逻辑补充", "道", 3, false, "选修：JLF 2010 旧适性试验（已停办的考试，只作补充）"],
];
export const L4 = { L1: "日语长句误读", L2: "必要・充分弄反", L3: "漏掉隐藏条件", L4: "带入题外常识" };

// ---------- 共用工具（传给各子页面） ----------
const S = () => X.state();
const coll = (c) => (S()[c] ||= {});
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
// 第一版的键（cfg、d:日期）不带 m: 前缀：读到就搬过去（只第一版用过一天，旧的设置作废，按新顺序的默认值来）
function migrate() {
  const f = coll("mflow");
  for (const k of Object.keys(f)) {
    if (k === "cfg") { delete f[k]; continue; }
    if (/^d:\d{4}-/.test(k)) { f[`m:${k}`] ||= f[k]; delete f[k]; }
  }
}
// 每天的份量：没手动定过（m）就按最近 14 天实际做的走（练过的日子 ≥3 天时取平均），不用自己估
const autoN = (k, def) => {
  const v = [];
  for (let i = 1; i <= 14; i++) { const r = coll("mflow")[`m:d:${addDays(-i)}`]; if (r?.[k]) v.push(r[k]); }
  return v.length >= 3 ? Math.max(1, Math.round(v.reduce((a, b) => a + b, 0) / v.length)) : def;
};
const cfg = () => {
  const c = coll("mflow")["m:cfg"] || {};
  const lines = {};
  for (const [k, , , n, on] of LINES) { const L = c.lines?.[k], m = !!L?.m; lines[k] = { on: L?.on ?? on, m, n: Math.max(0, m ? +(L.n ?? n) : autoN(k, n)) }; }
  return { ...c, lines };
};
const EMPTY = () => ({ rev: 0, rms: 0, train: 0, essay: 0, read: 0, logic: 0 });
const dayRec = () => (coll("mflow")[`m:d:${X.today()}`] ||= EMPTY());
const dayGet = () => coll("mflow")[`m:d:${X.today()}`] || EMPTY();
let lastAct = 0;
function tick(line, inc = 0) {
  const now = Date.now(), sec = Math.round(Math.min(lastAct ? now - lastAct : 30e3, 5 * 60e3) / 1000);
  lastAct = now;
  const s = S(), d = X.today();
  if (sec > 0) { s.days ||= {}; s.days[d] = (s.days[d] || 0) + sec; const r = dayRec(); r.sec = (r.sec || 0) + sec; } // sec：当天花在未修上的时间，规划按它估（pace.js）
  if (line && inc) { const r = dayRec(); r[line] = (r[line] || 0) + inc; }
  X.save();
}
const mark = () => { if (Date.now() - lastAct > 5 * 60e3) lastAct = Date.now(); };
function addRev(kind, id, payload = {}) {
  const k = `m:r:${kind}:${id}`, old = coll("mrev")[k];
  coll("mrev")[k] = { ...(old || {}), kind, ref: id, ...payload, due: addDays(1), iv: 1, n: old?.n || 0, at: old?.at || Date.now() };
  X.save();
}
const dueRevs = () => { const t = X.today(); return Object.entries(coll("mrev")).filter(([, v]) => v?.due && v.due <= t).sort((a, b) => a[1].due.localeCompare(b[1].due)); };
async function api(p, body, method) {
  if (ENV.api == null) { const pr = localProbe(); if (pr) await Promise.race([pr, new Promise((r) => setTimeout(r, 3000))]); }
  const r = await fetch(apiUrl(p), body === undefined && !method ? undefined : { method: method || "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const d = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(d?.error || `HTTP ${r.status}`); e.data = d; throw e; }
  return d;
}
let bootMemo = null;
async function boot(force) {
  if (!force && bootMemo && Date.now() - bootMemo.at < 60e3) return bootMemo.val;
  const val = await api("/api/mishu/bootstrap");
  bootMemo = { at: Date.now(), val };
  return val;
}
let schoolMemo = null;
const schools = async () => (schoolMemo ||= await api("/api/mishu/schools"));
const needLocal = (what = "未修模块") => `<div class="empty">${what}的资料（原书切片・公开真题・AI 脚本）只放在这台电脑的 <code>data/mishu/local/</code>，要开着本地服务（<code>npm start</code>）才能用。<br><span class="muted small">点右上角「本地服务」开关，或在终端运行 npm start。</span></div>`;
// 点词「＋ 加入复习」→ 未修的生词本（和教养精读同一本）
const wordBook = {
  has: (b) => !!coll("mrev")[`m:r:word:${b}`],
  toggle: (t) => { const k = `m:r:word:${t.ja}`; if (coll("mrev")[k]) { delete coll("mrev")[k]; X.save(); } else addRev("word", t.ja, { ja: t.ja, sf: t.ja, yomi: t.yomi, zh: t.zh, note: t.note, ex: t.ex }); },
};
const H = { wordBook, api, boot, lastBoot: () => bootMemo?.val, schools, cfg, dayGet, dayRec, tick, mark, addRev, addDays, coll, needLocal, L4, LINES,
  imgUrl: (f) => apiUrl(`/api/mishu/logic-img/${f}`), url: (p) => apiUrl(p), back: () => `<a class="link" href="#/m">← 未修・今天</a>` };

export function initMishu(ctx) {
  X = ctx;
  for (const f of [initMishuLogic, initMishuEssay, initMishuRead, initMishuPrep, initMishuTrain, initMishuIv]) f(ctx, H);
  const b = X.$("#trackBtn");
  if (b) b.onclick = () => {
    const inM = isM();
    X.pref.set(inM ? "trackM" : "trackJ", location.hash || "#/");
    location.hash = inM ? X.pref.get("trackJ", "#/") : X.pref.get("trackM", "#/m");
  };
}
const isM = () => /^#\/m(\/|$)/.test(location.hash);
// 每次路由都调：既修路由还原既修顶栏，#/m… 切到未修顶栏（刷新留在原页靠 hash 本身）
export function syncTrack() {
  const m = isM();
  document.documentElement.classList.toggle("track-m", m);
  const b = X.$("#trackBtn");
  if (b) {
    b.innerHTML = `<span class="${m ? "" : "cur"}">既修・司法</span><span class="${m ? "cur" : ""}">未修</span>`;
    b.title = m ? "现在是法科大学院・未修备考。点一下回到既修・司法" : "现在是既修・司法。点一下切到法科大学院・未修备考";
  }
  if (m) {
    const [, , sub0] = location.hash.split("/"), sub = (sub0 || "").split("?")[0];
    document.querySelectorAll(".mishu-nav a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === (sub && !["go", "review", "start"].includes(sub) ? `#/m/${sub}` : "#/m")));
  }
}

export async function viewMishu(sub, a, b) {
  X.onLeave(() => stopSpeak());
  migrate();
  mark();
  sub = (sub || "").split("?")[0];
  if (sub === "start") return viewStart();
  if (sub === "train") return viewTrain(a);
  if (sub === "logic") return viewLogic(a, b);
  if (sub === "essay") return viewEssay(a, b);
  if (sub === "read") return viewRead(a, b);
  if (sub === "prep") return viewPrep(a, b);
  if (sub === "iv") return viewIv(a, b);
  if (sub === "review") return viewMReview();
  if (sub === "go") return goNext();
  return viewConsole();
}

// ---------- 今天该做什么 ----------
async function plan() {
  const B = await boot(), c = cfg(), d = dayGet();
  const due = dueRevs().length, room = d.rms >= CAP_MS ? 0 : Math.max(0, CAP_N - d.rev);
  const rv = { all: due, todo: Math.min(due, room), done: d.rev, capped: due > room };
  const lines = {};
  for (const [k] of LINES) {
    const L = c.lines[k], done = d[k] || 0;
    lines[k] = { on: L.on, n: L.n, done, left: L.on ? Math.max(0, L.n - done) : 0 };
  }
  lines.train.next = trainNext(); lines.logic.next = logicNext(B); lines.read.next = readNext(B); lines.essay.next = essayNext(B);
  return { B, rv, lines };
}
// 顺序：第 0 步 → 主线（新内容先做，脑子最清醒）→ 复习 → 打开的选修线
async function goNext() {
  try {
    if (!started()) return void (location.hash = "#/m/start");
    const P = await plan();
    const L = P.lines.train;
    if (L.left && L.next) return void (location.hash = L.next.href);
    if (P.rv.todo) return void (location.hash = "#/m/review");
    for (const [k] of LINES.slice(1)) { const x = P.lines[k]; if (x.left && x.next) return void (location.hash = x.next.href); }
    X.toast("今天的未修份量都做完了 🎉", 2500);
    location.hash = "#/m";
  } catch (e) { X.app.innerHTML = needLocal(); }
}

async function viewConsole() {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head"><h1>未修・今天</h1><span class="muted small">法科大学院 法学未修者コース（日大・筑波）：从考试倒推，由小到大练读写</span></div><div class="m-console" id="mc"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mc");
  let P;
  try { P = await plan(); } catch (e) { box.innerHTML = needLocal(); return; }
  const c = cfg(), dl = await deadlines().catch(() => []);
  if (c.lines.read.on) readAhead(P.B); // 教养脚本超前 3 节滚动续杯（只在教养线开着时；服务端每天最多自动 3 节、串行）
  const T = P.lines.train, lv = trainLevel(), [, lvName, lvDesc] = levelOf(lv);
  const opt = LINES.slice(1).filter(([k]) => P.lines[k].on);
  const anyOn = LINES.some(([k]) => P.lines[k].on);
  const allDone = anyOn && started() && !T.left && !P.rv.todo && opt.every(([k]) => !P.lines[k].left);
  const paused = !anyOn && !P.rv.todo; // 四条线都关着：没有「今天的份量」，不能说做完了
  const soon = dl.filter((x) => !x.done).slice(0, 3);
  box.innerHTML = `
    ${started() ? "" : `<section class="card m-step0"><b>第 0 步：先看清目标</b><div class="small">先看两所学校实际考什么、一道真题要你写什么，再从最小的练习开始（约 15 分钟）。</div><div class="st-btns"><a class="act big" href="#/m/start">开始第 0 步 →</a></div></section>`}
    <section class="m-today card">
      <div class="m-lvbar">${LEVELS.map(([L, n]) => `<span class="${L < lv ? "done" : L === lv ? "cur" : ""}">L${L} ${n}</span>`).join("<i>›</i>")}</div>
      <ol class="m-plan">
        <li class="${T.on && !T.left ? "ok" : ""}"><b>主线 · L${lv} ${lvName}</b> ${T.on ? `${T.done}/${T.n} 题${T.left ? ` · <a href="${T.next.href}">去练 →</a>` : " ✓"}` : "（关着）"}<div class="muted small">${lvDesc}</div></li>
        ${P.rv.all || P.rv.done ? `<li class="${P.rv.todo ? "" : "ok"}"><b>复习</b> 今天 ${P.rv.done} 条${P.rv.todo ? ` · 还有 ${P.rv.todo} 条` : " ✓"}${P.rv.capped ? `<div class="muted small">到期 ${P.rv.all} 条，每天封顶 ${CAP_N} 条 / 15 分钟，其余顺延</div>` : ""}</li>` : ""}
        ${opt.map(([k, name, unit, , , desc]) => { const L = P.lines[k]; return `<li class="${L.left ? "" : "ok"}"><b>${name}</b> ${L.done}/${L.n} ${unit}${L.left ? (L.next ? ` · <a href="${L.next.href}">${esc(L.next.label)}</a>` : ` · <span class="muted">${k === "essay" ? "还没有伴读就绪的真题" : "没有可做的了"}</span>`) : " ✓"}<div class="muted small">${desc}</div></li>`; }).join("")}
      </ol>
      <div class="st-btns">${paused ? `<button class="act big" data-open>打开主线（读写阶梯），开始练 →</button><span class="muted small">现在四条线都关着，今天没有安排</span>` : `<a class="act big" href="${allDone ? T.next.href : "#/m/go"}">${!started() ? "▶ 从第 0 步开始" : allDone ? "今天的份量做完了 · 再来一题" : "▶ 开始今天"}</a>`}<a class="link" href="#/m/train">读写阶梯全貌</a>${P.rv.all ? `<a class="link" href="#/m/review">复习（${P.rv.all} 条到期）</a>` : ""}</div>
    </section>
    <section class="card">
      <h3>书类・面接 <a class="link small" href="#/m/prep/doc">我的书类 →</a> <a class="link small" href="#/m/iv">面接练习 →</a> <a class="link small" href="#/m/prep/chk">死线清单 →</a></h3>
      <div class="muted small">日大面接 150 分（小论文当天下午），面试官会照着你的志望理由書问，所以书类和面接要和读写一起推进：先在「书类」写好，再到「面接」练。</div>
      ${soon.length ? `<ul class="m-dl">${soon.map((x) => `<li class="${x.days == null ? "" : x.days < 0 ? "late" : x.days <= 14 ? "warn" : ""}"><span class="tag">${esc(x.school)}</span>${esc(x.title)}<span class="sp"></span>${x.days == null ? `<span class="muted small">先填出愿截止日</span>` : x.days < 0 ? `已过 ${-x.days} 天` : `还剩 ${x.days} 天（${x.date}）`}</li>`).join("")}</ul>` : dl.length ? `<div class="ok">清单都完成了 ✓</div>` : ""}
    </section>
    <section class="card">
      <h3>每日份量 <span class="muted small">没手动定过的，按你最近两周实际做的量自动走；选修线默认关，需要时打开</span></h3>
      <div class="m-cfg">${LINES.map(([k, name, unit]) => `<label class="m-cfg-row"><input type="checkbox" data-on="${k}" ${c.lines[k].on ? "checked" : ""}> ${name}
        <span class="sp"></span>每天 <input type="number" min="0" max="20" data-n="${k}" value="${c.lines[k].n}"> ${unit}${c.lines[k].m ? ` <button class="mini" data-auto="${k}" title="改回按实际进度自动">改回自动</button>` : ' <span class="muted small">自动</span>'}</label>`).join("")}</div>
    </section>
    <section class="card m-stat"><h3>进度</h3>${statHtml(P.B)}</section>
    <section class="card m-prof"><h3>薄弱点档案 <span class="muted small">最近 14 天，从你的作答记录里机械地抽出来</span></h3><div class="small muted" id="mcProf">载入中…</div></section>`;
  api("/api/mishu/profile").then((r) => {
    const el = X.$("#mcProf"); if (!el) return;
    el.innerHTML = r.text ? `<ul>${r.text.split("\n").map((l) => `<li>${esc(l.replace(/^- /, ""))}</li>`).join("")}</ul><div>AI 批改（读写阶梯・小论文）和面接会读到这几行：只在你<b>又犯同样的毛病</b>时点一句，评分标准不变；面试官可能挑一条追问一次。</div>`
      : "还没有可以归纳的记录。读写阶梯・小论文・教养思考题・逻辑错题・面接练得越多，这里越准。";
  }).catch(() => { const el = X.$("#mcProf"); if (el) el.textContent = "要开着本机服务才能看。"; });
  const setLines = (f) => { const cur = cfg(); f(cur.lines); coll("mflow")["m:cfg"] = { ...cur, lines: Object.fromEntries(Object.entries(cur.lines).map(([k, L]) => [k, L.m ? L : { on: L.on }])) }; X.save(); viewConsole(); };
  box.querySelector("[data-open]")?.addEventListener("click", () => setLines((L) => { L.train.on = true; }));
  box.querySelectorAll("[data-auto]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); setLines((L) => { L[b.dataset.auto].m = false; }); }));
  box.querySelectorAll("[data-on],[data-n]").forEach((el) => (el.onchange = () => {
    const k = el.dataset.on || el.dataset.n;
    setLines((L) => { if (el.dataset.on) L[k].on = el.checked; else Object.assign(L[k], { n: Math.max(0, Math.min(20, +el.value || 0)), m: true }); });
    X.toast("已保存");
  }));
}
function statHtml(B) {
  const lg = coll("mlogic"), rd = coll("mread"), es = coll("messay"), tr = coll("mflow")["m:train"] || {};
  const tried = Object.values(lg).filter((v) => v?.n).length;
  const units = (B.books || []).reduce((a, b) => a + b.units.length, 0), doneU = Object.values(rd).filter((v) => v?.done).length;
  const tAll = Object.keys(es).filter((k) => k.startsWith("m:t:")).length, tOk = Object.entries(es).filter(([k, v]) => k.startsWith("m:t:") && v?.verdict === "good").length;
  return `<div class="m-kpi"><div><b>L${trainLevel()}</b><span>读写阶梯当前级别</span></div>
    <div><b>${tOk}</b>/${tAll}<span>读写练习 ✓ / 做过</span></div>
    <div><b>${Object.entries(es).filter(([k, v]) => k.startsWith("m:e:") && v?.stage >= 4).length}</b>/${B.essays.length}<span>真题走完 4 阶</span></div>
    <div><b>${doneU}</b>/${units}<span>教养微单元（选修）</span></div>
    <div><b>${tried}</b>/${B.logic.length}<span>逻辑补充（选修）</span></div></div>`;
}

// ---------- 合并复习：逻辑错题・教养思考题・论点卡・表达改写卡（每天封顶 15 条 / 15 分钟） ----------
async function viewMReview() {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>未修・今日复习</h1><span class="muted small">逻辑错题・教养思考题・论点卡・表达改写卡合在一起，每天最多 ${CAP_N} 条 / 15 分钟，超出的顺延</span></div><div class="study-ai" id="mr"></div>`;
  const box = X.$("#mr");
  let t0 = Date.now();
  const finish = (k, good) => {
    const v = coll("mrev")[k]; if (!v) return;
    v.iv = good === 2 ? Math.round((v.iv || 1) * 2.5) : good === 1 ? Math.max(1, Math.round((v.iv || 1) * 1.2)) : 1;
    v.n = (v.n || 0) + 1; v.last = good; v.due = addDays(v.iv);
    const r = dayRec(), ms = Math.min(Date.now() - t0, 3 * 60e3);
    r.rev++; r.rms += ms;
    tick(); show();
  };
  const grades = (k) => `<div class="st-btns"><span class="muted small">对照之后：</span><button data-g="0">忘了</button><button data-g="1">模糊</button><button data-g="2">记得</button></div>`;
  const show = async () => {
    const d = dayGet(), due = dueRevs();
    if (!due.length || d.rev >= CAP_N || d.rms >= CAP_MS) {
      box.innerHTML = `<div class="st st-end"><b>${d.rev ? `今天的复习做完了（${d.rev} 条）。` : "今天没有要复习的。"}</b>${due.length ? `<div class="muted">还有 ${due.length} 条到期，今天已到上限，明天接着来。</div>` : ""}
        <div class="st-btns"><a class="act" href="#/m/go">继续今天 →</a><a class="link" href="#/m">回控制台</a></div></div>`;
      return;
    }
    t0 = Date.now();
    const [k, v] = due[0];
    const head = `<div class="rv-head"><span class="muted small">今天第 ${d.rev + 1} 条 / 上限 ${CAP_N} · 已用 ${Math.round(d.rms / 60e3)} 分钟 · ${{ logic: "逻辑错题", read: "教养思考题", card: "正反论点卡", mcard: "方法卡", rw: "表达改写卡", word: "生词", expr: "可借用的表达" }[v.kind] || v.kind}</span></div>`;
    if (v.kind === "logic") {
      box.innerHTML = `${head}<div class="st"><div>${esc(v.title || v.ref)}${v.tag ? ` <span class="tag">${v.tag} ${L4[v.tag] || ""}</span>` : ""}</div>
        <div class="muted small">上次${v.pick ? `选了 ${v.pick}` : "没答好"}。重新做一遍（限时），做完回到这里打分。</div>
        <div class="st-btns"><a class="act" href="#/m/logic/${v.ref}?rev=1">重做这道 →</a></div>${grades(k)}</div>`;
    } else if (v.kind === "read") {
      box.innerHTML = `${head}<div class="st"><div class="q">${esc(v.q)}</div><textarea class="st-in" placeholder="先自己想 / 写（不提交）"></textarea>
        <div class="st-btns"><button class="act" data-rv>看模范答案</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-rv]").onclick = () => { box.querySelector(".slot").innerHTML = `<div class="st-key">${esc(v.a)}${v.ja ? `<div lang="ja" class="ja-ref">${esc(v.ja)}</div>` : ""}</div>${grades(k)}`; bindG(); };
    } else if (v.kind === "card") {
      box.innerHTML = `${head}<div class="st"><div class="q"><span class="kind">论点</span>${esc(v.topic)}</div><div class="muted small">先说出正反两方的立场和理由、分岐点，再看卡片。</div>
        <textarea class="st-in" placeholder="A 说… / B 说… / 分岐点…"></textarea><div class="st-btns"><button class="act" data-rv>看卡片</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-rv]").onclick = () => { box.querySelector(".slot").innerHTML = `<div class="st-key"><p><b>A</b> ${esc(v.thesisA)}</p><p><b>B</b> ${esc(v.thesisB)}</p><p><b>分岐点</b> ${esc(v.balancePoint)}</p>${v.sampleJa ? `<div lang="ja" class="ja-ref">${esc(v.sampleJa)}</div>` : ""}</div>${grades(k)}`; bindG(); };
    } else if (v.kind === "rw") {
      box.innerHTML = `${head}<div class="st"><div class="muted small">把自己答案里的这句改成学术日语（である体）：</div><div lang="ja" class="q">${esc(v.quote)}</div>
        <textarea class="st-in" lang="ja" placeholder="改写"></textarea><div class="st-btns"><button class="act" data-rv>看改写</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-rv]").onclick = () => { box.querySelector(".slot").innerHTML = `<div class="st-key"><div lang="ja" class="ja-ref">${esc(v.better)}</div><div class="muted small">${esc(v.zh || "")}</div></div>${grades(k)}`; bindG(); };
    } else if (v.kind === "word") {
      // 生词：看词 → 想读音和意思 → 对照（原句里标出来）
      box.innerHTML = `${head}<div class="st"><div class="q m-rv-w" lang="ja">${esc(v.ja)}</div><div class="muted small">先说出读音和意思${v.title ? `（出自《${esc(v.title)}》）` : ""}</div>
        <div class="st-btns"><button class="act" data-rv>看答案</button><button data-say>▶ 读</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-say]").onclick = () => speak(v.sf || v.ja);
      box.querySelector("[data-rv]").onclick = () => {
        const ex = String(v.ex || ""), p = ex.indexOf(v.sf || v.ja), w = v.sf || v.ja;
        box.querySelector(".slot").innerHTML = `<div class="st-key"><div><b lang="ja">${esc(v.yomi || "")}</b>　${esc(v.zh || "（没有释义）")}</div>${v.note ? `<div class="small">${esc(v.note)}</div>` : ""}
          ${ex ? `<div lang="ja" class="ja-ref small">${p >= 0 ? `${esc(ex.slice(0, p))}<mark>${esc(w)}</mark>${esc(ex.slice(p + w.length))}` : esc(ex)}</div>` : ""}</div>${grades(k)}`;
        bindG();
      };
    } else if (v.kind === "expr") {
      box.innerHTML = `${head}<div class="st"><div class="q">${esc(v.zh)}</div><div class="muted small">这个意思，原书用的日语说法是？（句型：<span lang="ja">${esc(v.pat || "")}</span>）</div>
        <textarea class="st-in" lang="ja" placeholder="写出来或说出来"></textarea><div class="st-btns"><button class="act" data-rv>看原文</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-rv]").onclick = () => {
        const ex = String(v.ex || ""), p = ex.indexOf(v.ja);
        box.querySelector(".slot").innerHTML = `<div class="st-key"><div lang="ja"><b>${esc(v.ja)}</b></div>${ex ? `<div lang="ja" class="ja-ref small">${p >= 0 ? `${esc(ex.slice(0, p))}<mark>${esc(v.ja)}</mark>${esc(ex.slice(p + v.ja.length))}` : esc(ex)}</div>` : ""}</div>${grades(k)}`;
        bindG();
      };
    } else if (v.kind === "mcard") {
      box.innerHTML = `${head}<div class="st"><div class="q"><span class="kind">方法</span><span lang="ja">${esc(v.name)}</span></div><div class="muted small">先说出这个方法的要点、为什么、怎么做，再看卡片。</div>
        <textarea class="st-in" placeholder="要点… / 为什么… / 步骤…"></textarea><div class="st-btns"><button class="act" data-rv>看卡片</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-rv]").onclick = () => { box.querySelector(".slot").innerHTML = `<div class="st-key"><p><b>要点</b> ${esc(v.rule)}</p>${v.why ? `<p><b>为什么</b> ${esc(v.why)}</p>` : ""}${(v.how || []).length ? `<ol>${v.how.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}${v.pitfall ? `<p><b>常见错误</b> ${esc(v.pitfall)}</p>` : ""}</div>${grades(k)}`; bindG(); };
    } else { delete coll("mrev")[k]; X.save(); return show(); }
    bindG();
    function bindG() { box.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => finish(k, +b.dataset.g))); }
  };
  show();
}
