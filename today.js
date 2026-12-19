// AI 学习模式的首页「▶ 开始今天」：系统排好今天要做的事，人只跟着往下点。
//   1. 合并复习（AI 学习的提问・日语输出 + 到期论证卡 + 上次答错的 ○×），每天封顶 15 条或 15 分钟，超出的顺延
//   2. 主线：多科并行。每科一条自己的讲次线（data/index/core.json 按科目切开），各自开关・档位（1–4 有出处的重点，5 全讲〈默认〉；
//      行政法・会社法・商法只有全讲）・每天几讲；「▶ 开始今天」在开着的科目之间轮流推，每讲走单讲 4 步流水线（study.js）
//   3. 学完的讲次进「随身听复听清单」，第二天用随身听模式 1.25× 重听原声
//   4. 周日：筑波真题解剖伴读（tools/kakomon-gen.mjs 生成）
// 记录：S.flow.cfg.subj[科目] = {on, tier, perDay（0/没有 = 自动按截止日算）}（旧的 cfg.tier / cfg.perDay 只用来给民法当初始值）；S.flow["d:日期"] = {rev:已复习条数, ms:复习用时}；S.flow["kg:题id"] = {done:日期}
//       讲次的完成在 S.study[讲id].finished（study.js），复听在 S.study[讲id].listen
import { LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=e338ac0488";
import { ENV, loadCore, loadLecture, loadStudy, loadKakomonGuides, loadKakomonGuide, studyAhead, studyJobs } from "./store.js?v=e338ac0488";
import { genState, flat, srev, rec, stepHtml, check, quotesHtml, bindPip, pipClose, pipOpen, addDays, ts, lectureFinish } from "./study.js?v=e338ac0488";
import { linkLaws, lectureLaw, SUBJECT_LAW } from "./laws.js?v=e338ac0488";
import { speak, stopSpeak } from "./speak.js?v=e338ac0488";

let X;
export function initToday(ctx) { X = ctx; }
const CAP_N = 15, CAP_MS = 15 * 60e3;
let genTok = 0; // 控制台每画一次加 1，旧的「生成中」轮询自己停
// 新课截止：2027-07-01（第 8–9 个月留给筑波真题全真限时手写）
const MAIN_END = "2027-07-01";
const flow = () => (X.state().flow ||= {});
const cfg = () => flow().cfg || { tier: 0 };
const dayGet = () => flow()[`d:${X.today()}`] || { rev: 0, ms: 0 };
const dayRec = () => (flow()[`d:${X.today()}`] ||= { rev: 0, ms: 0 });
const studyOf = (id) => X.state().study?.[id];
const finished = (id) => !!studyOf(id)?.finished;
const lecName = (id) => { const l = LECTURE_BY_ID[id]; return l ? `${SUBJECT_BY_ID[l.subject].title} 第${l.n}講` : id; };
const daysTo = (d) => Math.max(1, Math.round((new Date(d) - new Date(X.today())) / 864e5));

// ---------- 队列：每科一条线 ----------
const SHIHO_ONLY = ["gyosei", "kaisha", "shoho"]; // 只考司法試験的科目：没有重点档，只有全讲
const ymd = (ms) => new Date(ms).toLocaleDateString("sv-SE");
function subjCfg(C, sj) {
  const c = cfg(), sc = c.subj?.[sj];
  if (sc) return sc;
  // 还没按科目设过：民法沿用以前的全科设置，其他科先关着
  return sj === "minpo" ? { on: true, tier: c.tier || C.defaultTier, perDay: c.perDay || 0 } : { on: false, tier: C.defaultTier, perDay: 0 };
}
function setSubj(C, sj, patch) {
  const c = flow().cfg = { ...cfg() };
  c.subj = { ...Object.fromEntries(C.order.map((x) => [x, subjCfg(C, x)])), ...(c.subj || {}) };
  c.subj[sj] = { ...c.subj[sj], ...patch };
  X.save();
}
async function queue() {
  const C = await loadCore();
  if (!C) return null;
  const today = X.today();
  const subs = C.order.map((sj) => {
    const sc = subjCfg(C, sj), only = SHIHO_ONLY.includes(sj);
    const tier = only ? 6 : Math.min(5, sc.tier || C.defaultTier);
    const list = C.list.filter((x) => x.id.startsWith(sj + "-") && x.tier <= tier);
    const left = list.filter((x) => !finished(x.id));
    const doneToday = list.filter((x) => studyOf(x.id)?.finished === today).map((x) => x.id);
    // 每天几讲：这一科剩下的讲次 ÷ 到截止的天数（今天学完的算在今天的份里）
    const auto = Math.max(1, Math.ceil((left.length + doneToday.length) / daysTo(MAIN_END)));
    const perDay = sc.perDay || auto;
    const daysNeed = Math.ceil(Math.max(0, left.length - Math.max(0, perDay - doneToday.length)) / perDay);
    const d = new Date(`${today}T00:00:00`); d.setDate(d.getDate() + daysNeed);
    const finish = d.toLocaleDateString("sv-SE");
    return { sj, on: !!sc.on, only, tier, list, left, cur: left[0], doneToday, perDay, auto, manual: !!sc.perDay, finish,
      need: sc.on && left.length ? Math.max(0, perDay - doneToday.length) : 0 };
  });
  const active = subs.filter((x) => x.on);
  // 下一讲推哪一科：今天已经开始做的那一讲优先；否则完成比例最低的科目（同比例按科目顺序）
  const want = active.filter((x) => x.need && x.cur);
  const pick = want.find((x) => { const R = studyOf(x.cur.id); return R?.t && ymd(R.t) === today && !R.finished; })
    || want.sort((a, b) => a.doneToday.length / a.perDay - b.doneToday.length / b.perDay)[0] || null;
  return { C, subs, active, pick, doneToday: subs.flatMap((x) => x.doneToday) };
}
const estLec = (id) => { const l = LECTURE_BY_ID[id]; return l ? Math.round((l.dur / 60) * 0.6) + 12 : 45; }; // 对话≈视频 6 成 + ②③④ 约 12 分钟

// ---------- 合并复习 ----------
function reviewItems() {
  const t = X.today(), S = X.state(), t0 = new Date(`${t}T00:00:00`).getTime();
  const a = Object.entries(srev()).filter(([, v]) => v.due && v.due <= t).sort((x, y) => x[1].due.localeCompare(y[1].due)).map(([k]) => ({ kind: "study", k }));
  const b = Object.entries(S.quiz || {}).filter(([, v]) => v.last === false && (v.at || 0) < t0).map(([k]) => ({ kind: "quiz", k }));
  const c = Object.entries(S.cards || {}).filter(([, v]) => v.due && v.due <= t).map(([k]) => ({ kind: "card", k }));
  return [...a, ...b, ...c];
}
export function reviewToday() {
  const d = dayGet(), all = reviewItems();
  const room = d.ms >= CAP_MS ? 0 : Math.max(0, CAP_N - d.rev);
  return { items: all.slice(0, room), all: all.length, done: d.rev, ms: d.ms, capped: all.length > room };
}

// ---------- 传送带：去下一件事 ----------
export async function goNext() {
  if (reviewToday().items.length) { location.replace("#/sreview"); return; }
  if (new Date().getDay() === 0) {
    const g = (await loadKakomonGuides()).find((x) => !flow()[`kg:${x.id}`]?.done);
    if (g) { location.replace(`#/kg/${g.id}`); return; }
  }
  const q = await queue();
  if (q?.pick) { location.replace(`#/l/${q.pick.cur.id}`); return; }
  location.replace("#/");
}

// ---------- 控制台（AI 模式首页） ----------
export async function viewToday() {
  const { app, esc } = X;
  app.innerHTML = `<div class="empty">读取中…</div>`;
  const [q, guides] = await Promise.all([queue(), loadKakomonGuides()]);
  if (!location.hash.match(/^#?\/?$/)) return;
  if (!q) { app.innerHTML = `<div class="empty">还没有核心队列。在电脑上跑 <code>node tools/core-queue.mjs</code>。</div>`; return; }
  const rv = reviewToday(), inv = X.inv(), hasScript = (id) => (inv.study || []).includes(id);
  const sunday = new Date().getDay() === 0, gTodo = guides.find((x) => !flow()[`kg:${x.id}`]?.done);
  const want = q.active.filter((x) => x.need && x.cur);
  const lecMins = want.reduce((m, x) => m + estLec(x.cur.id) + (x.need - 1) * 45, 0);
  const mins = Math.min(rv.items.length, CAP_N) + lecMins + (sunday && gTodo ? 45 : 0);
  const allDone = !rv.items.length && !want.length && !(sunday && gTodo);
  const more = q.active.find((x) => x.cur);
  const stageName = { say: "① 中文懂法", read: "② 听读日语", out: "③ 日语输出", quiz: "④ ○× 收尾" };
  const sjName = (sj) => esc(SUBJECT_BY_ID[sj].title);
  const plan = [
    rv.items.length ? `<li><b>复习</b> ${rv.items.length} 条${rv.capped ? `（到期 ${rv.all} 条，今天封顶 ${CAP_N} 条 / 15 分钟，其余顺延）` : ""}</li>` : rv.done ? `<li class="ok">✓ 复习 ${rv.done} 条</li>` : "",
    sunday && gTodo ? `<li><b>周日真题伴读</b> ${esc(gTodo.title)}</li>` : "",
    ...want.map((x) => { const R = studyOf(x.cur.id);
      return `<li><b>${sjName(x.sj)}</b> 第${LECTURE_BY_ID[x.cur.id].n}講「${esc(LECTURE_BY_ID[x.cur.id].title)}」${R?.stage && !R.finished ? `· 从 ${stageName[R.stage]} 继续` : ""}${hasScript(x.cur.id) ? "" : ` <span class="tc-warn" data-gs="${x.cur.id}">对话脚本待生成</span>`}${x.need > 1 ? `，之后再 ${x.need - 1} 讲` : ""}</li>`; }),
    !q.active.length ? `<li>还没有开着的科目：在下面「科目」里勾选这阶段要学的科目。</li>` : "",
    q.doneToday.length ? `<li class="ok">✓ 今天学完 ${q.doneToday.map(lecName).join("、")}</li>` : "",
  ].filter(Boolean).join("");
  // 随身听复听：学完、还没在学完之后重听过的
  const S = X.state();
  const relisten = Object.entries(S.study || {}).filter(([id, v]) => v.finished && LECTURE_BY_ID[id] && !(v.listen?.last >= v.finished)).sort((a, b) => b[1].finished.localeCompare(a[1].finished));
  // 科目卡：档位用简称分段按钮（悬停看规则），每天讲数也是分段按钮
  const TSHORT = { 1: "筑波", 2: "精简", 3: "重点", 4: "A 级", 5: "全讲" };
  const tiers5 = q.C.tiers.filter((t) => t.tier <= 5);
  const seg = (items) => `<span class="sj-seg">${items.map(([attr, label, on, tip, cls = ""]) => `<button ${attr} class="${on ? "on" : ""} ${cls}" title="${esc(tip)}">${label}</button>`).join("")}</span>`;
  const card = (x) => { const d = x.list.length - x.left.length, t = q.C.tiers.find((y) => y.tier === x.tier);
    const nx = x.cur && LECTURE_BY_ID[x.cur.id];
    return `<div class="sj-card">
      <div class="sj-head"><h4>${sjName(x.sj)}</h4><span class="sj-count"><b>${d}</b> / ${x.list.length} 讲</span></div>
      <div class="sj-bar"><i style="width:${(d / Math.max(1, x.list.length)) * 100}%"></i></div>
      <div class="sj-ctl"><span class="sj-k">范围</span>${x.only ? `<span class="sj-v">全讲（只考司法試験）</span>`
        : seg(tiers5.map((y) => [`data-tset="${x.sj}:${y.tier}"`, TSHORT[y.tier], x.tier === y.tier, `档 ${y.tier} ${y.name}（这一科 ${y.per[x.sj]} 讲）：${y.rule}`, y.tag ? "rec" : ""]))}</div>
      ${x.only ? "" : `<div class="sj-tier">档 ${x.tier} · ${esc(t.name)}${t.tag ? ` <em>${esc(t.tag)}</em>` : ""}${x.tier === q.C.defaultTier ? ` <span class="muted">默认</span>` : ""}</div>`}
      <div class="sj-ctl"><span class="sj-k">每天</span>${seg([[`data-pset="${x.sj}:0"`, `自动 · ${x.auto}`, !x.manual, `按 ${MAIN_END} 前学完这一科自动算`], ...[1, 2, 3, 4].map((n) => [`data-pset="${x.sj}:${n}"`, String(n), x.manual && x.perDay === n, `每天 ${n} 讲`])])}<span class="sj-unit">讲</span></div>
      <div class="sj-foot">${nx ? `<a href="#/l/${x.cur.id}" class="sj-next">下一讲 · 第${nx.n}講 ${esc(nx.title)}</a>` : `<span class="sj-next">✓ 这一档学完了</span>`}
        <span class="sj-fin">${x.left.length ? `预计 <b class="${x.finish > MAIN_END ? "tc-late" : ""}">${x.finish.slice(5).replace("-", "/")}</b>${x.finish.slice(0, 4) !== MAIN_END.slice(0, 4) ? ` ${x.finish.slice(0, 4)}` : ""} 学完` : ""}</span>
        <button class="sj-off" data-on="${x.sj}:0" title="暂停这一科（进度保留）">暂停</button></div>
    </div>`; };
  const late = q.active.filter((x) => x.left.length && x.finish > MAIN_END);
  app.innerHTML = `<div class="tc">
    <section class="tc-hero">
      ${allDone ? `<div class="tc-big done">今天的任务完成了 ✓</div><div class="muted">想多学可以：${more ? `<a class="link" href="#/l/${more.cur.id}">再学一讲（${lecName(more.cur.id)}）</a>　` : ""}${relisten.length ? "或者听一遍下面的复听清单。" : ""}</div>`
        : `<a class="act tc-big" href="#/go">▶ 开始今天<small>预计 ${mins} 分钟</small></a>`}
      <ul class="tc-plan">${plan}</ul>
      <div class="muted small">每一步做完都有「继续今天 →」，系统按 复习 → ${sunday ? "真题伴读 → " : ""}各科主线（轮流）的顺序往下推。传统模式（视频・笔记・条文・判例・重点）在右上角切换，都还在。</div>
    </section>
    <section class="tc-box"><h3>科目<span class="muted small">${q.active.length ? `在学 ${q.active.length} 科 · 每天共 ${q.active.reduce((n, x) => n + (x.left.length ? x.perDay : 0), 0)} 讲` : "选几科一起学，系统轮流推"}</span></h3>
      ${q.active.length ? `<div class="sj-grid">${q.active.map(card).join("")}</div>` : ""}
      ${q.subs.some((x) => !x.on) ? `<div class="sj-add"><span class="muted small">${q.active.length ? "加一科" : "从这里开始"}</span>${q.subs.filter((x) => !x.on).map((x) => `<button data-on="${x.sj}:1" title="开始学这一科（${x.only ? "全讲" : `档 ${x.tier}`}，${x.list.length} 讲）">＋ ${sjName(x.sj)}<small>${x.list.length - x.left.length ? `${x.list.length - x.left.length}/` : ""}${x.list.length}</small></button>`).join("")}</div>` : ""}
      ${(() => { const n = q.active.reduce((m, x) => m + (x.left.length ? x.perDay : 0), 0);
        return n > 3 ? `<div class="sj-tip small">现在各科合计每天 ${n} 讲。刚开始建议先开 1–2 科、每天 2–3 讲，跑顺了再加——量太大容易断档，断几天再回来会更难。</div>` : ""; })()}
      ${late.length ? `<div class="small tc-late">${late.map((x) => sjName(x.sj)).join("、")} 按现在的速度要晚于 ${MAIN_END} 学完（第 8–9 个月本来留给真题全真限时手写）：可以换小一档或加讲数。</div>` : ""}
      <details class="tc-legend"><summary class="muted small">档位是什么意思</summary>
        <ul class="small">${q.C.tiers.filter((t) => t.tier <= 5).map((t) => `<li><b>档 ${t.tier} ${esc(t.name)}</b>${t.tag ? ` <em>${esc(t.tag)}</em>` : ""}${t.tier === q.C.defaultTier ? "（默认）" : ""}：${esc(t.rule)}</li>`).join("")}</ul>
        <div class="muted small">档位嵌套（档 1 ⊂ 2 ⊂ … ⊂ 5），每科分开设，换档不丢进度，已学的自动跳过。档 1–4 只用有出处的重点标准（筑波・司法・予備出題趣旨、讲师原话的ランク、加藤ゼミ一覧）；档 5 按老师顺序一讲不跳，其中非重点讲走轻节奏（③ 可以一键略过，写对的不进背诵池）。行政法・会社法・商法只有全讲。学满当天各科的讲数「▶ 开始今天」就停，想多学点「再学一讲」。</div>
      </details>
    </section>
    <section class="tc-box"><h3>接下来的讲次</h3>
      ${q.active.length ? q.active.map((x) => `<div class="tc-grp">${sjName(x.sj)}</div>${x.left.slice(0, 3).map((y) => `<a class="tc-row" href="#/l/${y.id}"><span>第${LECTURE_BY_ID[y.id].n}講　${esc(LECTURE_BY_ID[y.id].title)}</span>
        <span class="tc-why" title="入选依据（rank.json 的出处）">${y.tier >= 5 ? `<span class="tc-base">体系基础·非重点</span>` : `${esc(y.why)}${y.rescue ? " · 防漏" : ""}`}</span>
        ${hasScript(y.id) ? `<span class="tc-ok">脚本 ✓</span>` : `<span class="tc-warn" data-gs="${y.id}">脚本待生成</span>`}</a>`).join("") || `<div class="muted small">这一科这一档都学完了。</div>`}`).join("") : `<div class="muted small">勾选科目后显示。</div>`}
      <div class="muted small">${ENV.api != null ? "对话脚本在后台自动续杯：开着的科目往后 3 讲缺脚本就排队生成（一次只跑 1 讲，每天自动最多 3 讲）；点进还没生成的讲次可以「⚡ 立即生成」插队。" : "对话脚本要在电脑上开着本地服务时在后台生成。"}没有脚本的讲次也能做 ② 听读日语 和 ④ ○×。</div>
    </section>
    <section class="tc-box"><h3>🎧 随身听复听清单</h3>
      ${relisten.length ? relisten.map(([id, v]) => `<div class="tc-row"><span>${lecName(id)}　${esc(LECTURE_BY_ID[id].title)}</span><span class="muted small">${v.finished === X.today() ? "今天学完 · 明天复听" : `${v.finished} 学完`}</span>
        <button data-listen="${id}" title="用随身听模式（只听声音 + 大字字幕）1.25× 重放老师原声">▶ 1.25× 复听</button></div>`).join("")
        : `<div class="muted small">学完的讲次会自动出现在这里，第二天通勤、散步时用随身听模式（<kbd>M</kbd>）1.25–1.5× 重听原声。</div>`}
    </section>
    <section class="tc-box"><h3>筑波真题伴读</h3>
      ${guides.length ? guides.map((g) => `<a class="tc-row" href="#/kg/${g.id}"><span>${esc(g.title)}</span><span class="${flow()[`kg:${g.id}`]?.done ? "tc-ok" : "tc-warn"}">${flow()[`kg:${g.id}`]?.done ? `✓ ${flow()[`kg:${g.id}`].done} 读过` : "未读"}</span></a>`).join("")
        : `<div class="muted small">${ENV.api == null ? "真题伴读要在电脑上开着本地服务才能看（问题文不放进仓库）。" : "还没有生成。<code>node tools/kakomon-gen.mjs r8 minpo 1</code>"}</div>`}
      <div class="muted small">每周日自动排进今天的队列（每周 1–2 题，按需生成）。</div>
    </section></div>`;
  const bindSet = (attr, key) => app.querySelectorAll(`[${attr}]`).forEach((b) => (b.onclick = () => { const [sj, v] = b.getAttribute(attr).split(":"); setSubj(q.C, sj, { [key]: key === "on" ? v === "1" : +v }); viewToday(); }));
  bindSet("data-on", "on"); bindSet("data-tset", "tier"); bindSet("data-pset", "perDay");
  // 自动续杯：开着的科目往后 3 讲有缺口就静默排队（开科・换档后也会重画到这里）；正在生成的显示「后台生成中…」，生成完刷新
  if (ENV.api != null) {
    const tok = ++genTok, gap = q.active.some((x) => x.left.slice(0, 3).some((y) => !hasScript(y.id)));
    const paint = async (j) => {
      if (tok !== genTok || !j || !location.hash.match(/^#?\/?$/)) return;
      let busy = false, fresh = false;
      app.querySelectorAll("[data-gs]").forEach((el) => {
        const g = genState(j, el.dataset.gs);
        if (g.s === "running") { busy = true; el.className = "tc-gen"; el.textContent = `后台生成中… ${Math.floor((Date.now() - g.started) / 60e3)} 分钟`; }
        else if (g.s === "queued") { busy = true; el.className = "tc-gen"; el.textContent = "排队生成"; }
        else if (g.s === "done") fresh = true;
        else if (g.s === "error") { el.className = "tc-warn"; el.textContent = "生成失败"; el.title = g.error || ""; }
      });
      if (fresh) { await X.reloadInv(); if (tok === genTok) viewToday(); return; }
      if (busy) setTimeout(async () => paint(await studyJobs()), 15e3);
    };
    (gap ? studyAhead() : studyJobs()).then(paint);
  }
  app.querySelectorAll("[data-listen]").forEach((b) => (b.onclick = () => {
    const R = rec(b.dataset.listen);
    R.listen = { n: (R.listen?.n || 0) + 1, last: X.today() };
    X.pref.set("audio", true); X.pref.set("rate", 1.25); X.save();
    location.hash = `#/lv/${b.dataset.listen}`;
  }));
}

// ---------- 合并复习（每天封顶 15 条 / 15 分钟） ----------
export async function viewReviewAll() {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 今天</a><h1>今日复习</h1><span class="muted small">提问・日语输出・论证卡・答错的 ○× 合在一起，每天最多 ${CAP_N} 条 / 15 分钟，超出的顺延，不堆债</span></div>
    <div class="study-ai" id="sa"></div>`;
  const box = X.$("#sa");
  bindPip(box);
  X.onLeave(() => { pipClose(); stopSpeak(); });
  const lecs = {}, docs = {};
  const lecData = async (id) => (lecs[id] ||= await loadLecture(id).catch(() => null));
  let t0 = Date.now();
  const tick = () => {
    const d = dayRec(), ms = Math.min(Date.now() - t0, 3 * 60e3), S = X.state(), t = X.today();
    d.rev++; d.ms += ms;
    S.days ||= {}; S.days[t] = (S.days[t] || 0) + Math.round(ms / 1000); // 学习时长也记进热力图・同步页・学习地图用的 S.days
    X.save();
  };
  const head = (id, extra = "") => { const r = reviewToday(); return `<div class="rv-head"><span class="muted small">今天第 ${r.done + 1} 条 / 上限 ${CAP_N} · 已用 ${Math.round(r.ms / 60e3)} 分钟 · ${lecName(id)}</span>${extra}</div>`; };
  const nextBtn = `<div class="st-btns"><button class="act" data-nx>下一条 →</button></div>`;
  const show = async () => {
    const r = reviewToday();
    if (!r.items.length) {
      box.innerHTML = `<div class="st st-end"><b>${r.done ? `今天的复习做完了（${r.done} 条）。` : "今天没有要复习的。"}</b>
        ${r.all ? `<div class="muted">还有 ${r.all} 条到期，今天已到上限，明天接着来。</div>` : ""}
        <div class="st-btns"><a class="act" href="#/go">继续今天 →</a><a class="link" href="#/">回控制台</a></div></div>`;
      return;
    }
    t0 = Date.now();
    const it = r.items[0], [id, key] = it.k.split("#");
    if (it.kind === "study") {
      docs[id] ||= await loadStudy(id).catch(() => null);
      const st = docs[id] && flat(docs[id]).find((x) => x.sk === key);
      if (!st) { delete srev()[it.k]; X.save(); return show(); }
      const R = { res: {}, ans: {} };
      box.innerHTML = head(id) + stepHtml(id, { ...st, first: false }, R, true);
      const ta = box.querySelector("#stIn");
      const finish = (res, extra) => {
        R.res[st.sk] = res; R.ans[st.sk] = extra;
        const v = srev()[it.k];
        if (res === "good") { v.iv = Math.round((v.iv || 1) * 2.5); v.n = (v.n || 0) + 1; } else v.iv = 1;
        v.last = res; v.at = Date.now(); if (extra.lang) v.lang = extra.lang; else delete v.lang; // 薄弱点档案用
        v.due = addDays(v.iv); tick();
        box.innerHTML = head(id, `<span class="muted small">下次：${v.iv} 天后</span>`) + stepHtml(id, { ...st, first: false }, R, false) + nextBtn;
        box.querySelector("[data-nx]").onclick = show;
        box.querySelectorAll(".ja-ref").forEach((el) => (el.onclick = () => speak(el.textContent)));
      };
      box.querySelector("[data-check]")?.addEventListener("click", async (e) => {
        const v = ta.value.trim(); if (!v) return;
        e.target.disabled = true; e.target.textContent = "AI 对照老师原话中…";
        try { const d = await check(id, st, v); finish(d.r, { a: v, fb: d.fb, again: d.again, fix: d.fix, lang: d.lang }); }
        catch (err) { e.target.disabled = false; e.target.textContent = "提交"; X.toast("出错了：" + (err.message || err), 3000); }
      });
      box.querySelector("[data-show]").onclick = () => {
        box.querySelector(".st-btns").outerHTML = `<div class="st-key">${st.k === "out" ? `<div lang="ja" class="ja-ref">${esc(st.ja)}</div>` : X.mdHtml(st.a)}${quotesHtml(id, st.quotes)}</div>
          <div class="st-btns"><button data-sg="good">我答对了</button><button data-sg="partial">对了一部分</button><button data-sg="miss">不会</button></div>`;
        box.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => finish(b.dataset.sg, { a: ta.value.trim(), self: true })));
      };
      setTimeout(() => ta?.focus({ preventScroll: true }), 50);
    } else if (it.kind === "quiz") {
      const q = (await lecData(id))?.quiz?.[+key];
      const S = X.state();
      if (!q) { S.quiz[it.k].last = null; X.save(); return show(); }
      box.innerHTML = head(id, `<span class="muted small">上次答错的 ○×</span>`) + `<div class="card quiz"><div class="qq" lang="ja">${esc(q.q)}</div>
        <div class="meta">${q.t != null ? `<button class="sq-t" data-pv="${id}" data-pt="${q.t}">▶ ${ts(q.t)}</button>` : ""}<span class="sp"></span><span class="ox"><button data-ox="1">○</button><button data-ox="0">×</button></span></div><div class="slot"></div></div>`;
      box.querySelectorAll("[data-ox]").forEach((b) => (b.onclick = () => {
        const v = b.dataset.ox === "1", right = q.a === v, st = S.quiz[it.k];
        st.n = (st.n || 0) + 1; if (right) st.ok = (st.ok || 0) + 1; st.last = right; st.at = Date.now();
        tick();
        box.querySelector(".card").classList.add(right ? "right" : "wrong");
        box.querySelector(".slot").innerHTML = `<div class="why"><b>${right ? "正解" : "不正解"}</b>　答案是 ${q.a ? "○" : "×"}。<span lang="ja">${esc(q.why)}</span></div>${right ? "" : `<div class="muted small">明天再来一次。</div>`}`;
        box.querySelectorAll("[data-ox]").forEach((x) => (x.disabled = true));
        linkLaws(box.querySelector(".slot"), lectureLaw(LECTURE_BY_ID[id]));
        box.insertAdjacentHTML("beforeend", nextBtn); box.querySelector("[data-nx]").onclick = show;
      }));
    } else {
      const c = (await lecData(id))?.cards?.[+key];
      const S = X.state();
      if (!c) { S.cards[it.k].due = ""; X.save(); return show(); }
      box.innerHTML = head(id, `<span class="muted small">论证卡</span>`) + `<div class="card"><div class="q">${c.kind ? `<span class="kind">${esc(c.kind)}</span>` : ""}${esc(c.q)}</div>
        <textarea class="st-in" placeholder="先在脑子里或这里写出来（不提交，只给自己对照）"></textarea>
        <div class="st-btns"><button class="act" data-reveal>看原文</button></div><div class="slot"></div></div>`;
      box.querySelector("[data-reveal]").onclick = () => {
        box.querySelector(".slot").innerHTML = `<div class="diff" lang="ja">${esc(c.a)}</div>`;
        linkLaws(box.querySelector(".slot"), lectureLaw(LECTURE_BY_ID[id]));
        box.querySelector("[data-reveal]").outerHTML = `<span class="muted small">对照之后：</span><button data-g="0">忘了</button><button data-g="1">模糊</button><button data-g="2">记得</button>`;
        box.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => {
          // 和传统模式的论证卡同一套间隔（app.js grade）
          const g = +b.dataset.g, cd = S.cards[it.k];
          cd.reps = (cd.reps || 0) + 1;
          cd.ivl = g === 0 ? 0 : g === 1 ? Math.max(1, Math.round((cd.ivl || 0) * 1.2)) : cd.ivl ? Math.round(cd.ivl * 2.5) : 2;
          cd.due = addDays(Math.max(1, cd.ivl)); tick(); show();
        }));
      };
    }
  };
  show();
}

// ---------- 筑波真题解剖伴读 ----------
const SUBQ_COLOR = ["q1", "q2", "q3", "q4", "q5"];
export async function viewKakomon(id) {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 今天</a><h1>真题伴读</h1></div><div id="kg"><div class="empty">读取中…</div></div>`;
  let g = null;
  try { g = await loadKakomonGuide(id); } catch (e) { X.$("#kg").innerHTML = `<div class="empty">${esc(e.message || "要在电脑上开着本地服务才能看")}</div>`; return; }
  if (!g) { X.$("#kg").innerHTML = `<div class="empty">还没有生成这道题的伴读。</div>`; return; }
  const box = X.$("#kg");
  X.onLeave(() => { pipClose(); stopSpeak(); });
  // 每句属于哪个小问的引金 / 可摘抄
  const trig = new Map(), copy = new Set();
  g.subqs.forEach((q, qi) => { q.triggers.forEach((t) => t.s.forEach((s) => trig.set(s, qi))); q.copy.forEach((c) => c.s.forEach((s) => copy.add(s))); });
  const lecLink = (l) => LECTURE_BY_ID[l] ? `<a class="link" href="#/l/${l}">${lecName(l)}「${esc(LECTURE_BY_ID[l].title)}」</a>${finished(l) ? `<span class="tc-ok">已学</span>` : `<span class="tc-warn" title="这道题用到、但还没学的讲次：优先补">未学 · 高优</span>`}` : esc(l);
  const topicOf = (tid) => g.topics.find((t) => t.tid === tid);
  const chk = (x) => x.check ? `<div class="kg-chk" title="交叉复核没有通过的地方，请以问题文和老师讲义为准">⚠ 复核意见：${esc(x.check)}</div>` : "";
  const done = flow()[`kg:${id}`]?.done;
  // 关系图：当事人排成一圈，连线写关系
  const P = g.parties, W = 520, H = 300, cx = W / 2, cy = H / 2, rx = 200, ry = 110;
  const pos = Object.fromEntries(P.map((p, i) => [p.p, [cx + rx * Math.cos((2 * Math.PI * i) / P.length - Math.PI / 2), cy + ry * Math.sin((2 * Math.PI * i) / P.length - Math.PI / 2)]]));
  const svg = `<svg class="kg-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="当事人关系图">
    ${g.rel.filter((r) => pos[r.a] && pos[r.b]).map((r) => { const [x1, y1] = pos[r.a], [x2, y2] = pos[r.b];
      return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><title>${esc(`${r.a}–${r.b}：${r.zh}`)}</title></line>`; }).join("")}
    ${P.map((p) => `<g><circle cx="${pos[p.p][0]}" cy="${pos[p.p][1]}" r="17"/><text x="${pos[p.p][0]}" y="${pos[p.p][1] + 5}" class="kg-pn">${esc(p.p)}</text></g>`).join("")}</svg>`;
  box.innerHTML = `<div class="kg">
    <div class="kg-title"><h2>${esc(g.title)}</h2><span class="muted small">生成 ${esc(g.model)} · 交叉复核 ${esc(g.verified.by)}${g.verified.ng ? ` · <span class="tc-warn">${g.verified.ng} 处复核未通过（已标 ⚠）</span>` : " · 全部通过"}</span></div>
    <div class="muted small">只做「解剖」：问题文的原句由程序原样取出，论点说明只依据老师讲义（已校对笔记）和官方出题趣旨，不写模范答案。</div>
    <section class="tc-box"><h3>当事人关系 <span class="muted small">连线 = 有关系（鼠标停在线上看是什么关系）</span></h3><div class="kg-rel">${svg}
      <div>${P.map((p) => `<div class="kg-p"><b>${esc(p.p)}</b> ${esc(p.zh)}${chk(p)}</div>`).join("")}
      ${g.rel.map((r) => `<div class="kg-p muted small">${esc(r.a)} — ${esc(r.b)}：${esc(r.zh)}${chk(r)}</div>`).join("")}</div></div></section>
    <section class="tc-box"><h3>时间线</h3><div class="kg-tl">${g.timeline.map((t) => `<div class="kg-ev"><span class="kg-d">${esc(t.d)}</span><span>${esc(t.zh)}</span><span class="kg-ja" lang="ja">${esc(t.ja)}</span>${chk(t)}</div>`).join("")}</div></section>
    <section class="tc-box"><h3>问题文 <span class="muted small">彩色底 = 触发论点的句子（颜色对应小问） · 下划线 = 答案里可以直接摘抄的事实 · 点一句朗读</span></h3>
      <div class="kg-mondai" lang="ja">${g.sents.map((s, i) => `<span class="kg-s ${trig.has(i) ? SUBQ_COLOR[trig.get(i)] : ""} ${copy.has(i) ? "cp" : ""}" data-s="${i}">${esc(s)}</span>`).join("")}</div></section>
    ${g.subqs.map((q, qi) => `<section class="tc-box kg-q ${SUBQ_COLOR[qi]}"><h3>小问 ${esc(q.n)} <span class="muted small">${q.pts || ""} 点</span></h3>
      <div class="kg-ask">${esc(q.ask_zh)}</div>${chk(q)}
      ${q.hja ? `<div class="kg-shushi"><span class="rk-src rk-k">出题趣旨</span><q lang="ja">${esc(q.hja)}</q></div>` : ""}
      <h4>论点 → 老师讲次</h4>${(q.tids || []).map((tid) => { const t = topicOf(tid); return t ? `<div class="kg-topic"><b>${esc(t.n)}</b>　${t.lec.map(lecLink).join("　")}</div>` : ""; }).join("") || `<div class="muted small">（候选论点里没有对应的）</div>`}
      ${q.rule_ja ? `<div class="kg-rule"><span class="muted small">规范（老师讲义${q.rule_src ? `：${lecLink(q.rule_src)}` : ""}）</span><div lang="ja" class="ja-ref">${esc(q.rule_ja)}</div></div>` : ""}
      <h4>触发线索（问题文原句）</h4>${q.triggers.map((t) => `<div class="kg-trig"><q lang="ja" data-say>${esc(t.ja)}</q><div>${esc(t.zh)}${topicOf(t.tid) ? `　<span class="muted small">→ ${esc(topicOf(t.tid).n)}</span>` : ""}</div>${chk(t)}</div>`).join("")}
      ${q.copy.length ? `<h4>可以直接摘抄的事实</h4>${q.copy.map((c) => `<div class="kg-copy"><q lang="ja" data-say>${esc(c.ja)}</q><div class="muted small">${esc(c.zh)}</div>${chk(c)}</div>`).join("")}` : ""}
    </section>`).join("")}
    <div class="st st-end"><div class="st-btns">${done ? `<span class="tc-ok">✓ ${done} 读过</span>` : `<button class="act" data-kg-done>这道题读完了 ✓</button>`}<a class="link" href="#/go">继续今天 →</a></div></div></div>`;
  // 没写法令名的条文号按真题科目的法令解释（旧文件没有 subject 就从 id「r8-minpo-1」里取）
  const kgLaw = SUBJECT_LAW[g.subject || id.split("-")[1]] || SUBJECT_LAW.minpo;
  box.querySelectorAll(".kg-q, .kg-mondai").forEach((el) => linkLaws(el, kgLaw));
  box.querySelectorAll(".kg-s, [data-say], .ja-ref").forEach((el) => el.addEventListener("click", (e) => { if (e.target.closest("a")) return; speak(el.textContent); }));
  box.querySelector("[data-kg-done]")?.addEventListener("click", () => { flow()[`kg:${id}`] = { done: X.today() }; X.save(); viewKakomon(id); });
}

export { lectureFinish };
