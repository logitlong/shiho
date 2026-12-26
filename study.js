// AI 学习模式的单讲 4 步流水线（#/l/<id>，「▶ 开始今天」也走这里）：
//   ① 中文懂法：对话脚本里的讲解和提问（data/study/<id>.json，tools/study-gen.mjs 生成）
//   ② 听读日语：先过术语，再由慢到快听（规范句慢速 → 常速 → 本讲要点 → 老师原声 0.75× → 1×），已校对的日文笔记整句（假名・点词・中文对照・条文弹窗）
//   ③ 日语输出：脚本里的「用日语说」（である体），AI 对照老师原话
//   ④ ○× 收尾：本讲 data/quiz/<id>.json
// 原则：内容和顺序 = 老师讲义；每一步都能点开老师原话（字幕原文 + 时间点）；AI 只判断回答、回答提问，标准是老师原话。
// 学习记录：S.study[讲id] = {stage, st:{say,read,out,quiz:true}, pos（①的位置）, opos（③的位置）, res:{步骤key:"good|partial|miss"},
//                            ans:{key:{a, fb}}, qa:[{q,a,cites}], done, finished:"完成日期", listen:{n,last}, ms:这一讲实际花的秒数}
//           S.srev[讲id#步骤key] = {due, iv, n}  次日复习（答错・不全的提问，和所有日语输出）
import { LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=af7f415c75";
import { ENV, apiUrl, loadStudy, loadLecture, loadCore, studyGen, studyAhead, studyJobs } from "./store.js?v=af7f415c75";
import { linkLaws, lectureLaw } from "./laws.js?v=af7f415c75";
import { speak, stopSpeak, ttsKind, plain } from "./speak.js?v=af7f415c75";
import { dress, jaText, furiBar } from "./jatext.js?v=af7f415c75";
import { lectureTerms, drill, addTerm, toggleTerm, hasTerm, bookOf, isTerm, GROUP } from "./terms.js?v=af7f415c75";
import { speed, leftMin } from "./pace.js?v=af7f415c75";

let X; // app.js 传来的工具：app, $, esc, mdHtml, toast, pref, save, today, state
export function initStudy(ctx) { X = ctx; }

export const isAI = () => X.pref.get("mode", "trad") === "ai";
export const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
export const ts = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const RL = { good: ["✓", "答对了"], partial: ["△", "部分对"], miss: ["✗", "没答到"] };

// 脚本 → 平铺的步骤列表（每步带 sk = "段.步"，intro 的 sk = "intro"；st.key 是日语输出的关键词）
export function flat(doc) {
  const out = [{ ...doc.intro, k: "intro", sk: "intro" }];
  doc.sections.forEach((sec, s) => sec.steps.forEach((st, i) => out.push({ ...st, sk: `${s}.${i}`, s, i, sec, first: i === 0 })));
  return out;
}
// 学习时长记进 S.days[今天]（秒，热力图・同步页・学习地图都看这个）：两次操作之间的间隔，每次最多算 5 分钟（离开不算）
let lastAct = 0;
export const studyMark = () => { if (Date.now() - lastAct > 5 * 60e3) lastAct = Date.now(); }; // 打开页面时开始计（连续学习时不打断）
// id：正在学的讲次 → 同时记进 S.study[id].ms（这一讲实际花了多久）和 S.flow["d:今天"].ls（今天花在新课上的），pace.js 用它们算你的速度
export function studyTick(id) {
  const now = Date.now(), S = X.state(), d = X.today();
  const sec = Math.round(Math.min(lastAct ? now - lastAct : 30e3, 5 * 60e3) / 1000);
  lastAct = now;
  if (sec <= 0) return;
  S.days ||= {}; S.days[d] = (S.days[d] || 0) + sec;
  if (!id) return;
  const R = rec(id); if (!R.finished) R.ms = (R.ms || 0) + sec;
  const f = ((S.flow ||= {})[`d:${d}`] ||= { rev: 0, ms: 0 }); f.ls = (f.ls || 0) + sec;
}
// 后台生成队列里这一讲的状态（/api/study-jobs）
export const genState = (j, id) => !j ? null : j.running?.id === id ? { s: "running", started: j.running.started }
  : j.queue?.includes(id) ? { s: "queued", ahead: j.queue.indexOf(id) + (j.running ? 1 : 0) }
  : j.recent?.[id] ? { s: j.recent[id].status, error: j.recent[id].error } : { s: "none" };
export const rec = (id) => { const S = X.state(); S.study ||= {}; return (S.study[id] ||= { pos: 0, res: {}, ans: {}, qa: [] }); };
export const srev = () => { const S = X.state(); return (S.srev ||= {}); };
export function dueReviews() { const t = X.today(); return Object.entries(srev()).filter(([k, v]) => v.due && v.due <= t && !isTerm(k)).map(([k]) => k); }

// ---------- 讲义原文（每步的引用） ----------
export function quotesHtml(id, quotes, cls = "") {
  const { esc } = X;
  return `<div class="sq ${cls}">${(quotes || []).map((q) => `<div class="sq-row"><button class="sq-t" data-pv="${q.id || id}" data-pt="${q.t}" title="在右下角的小窗口里从这里播放">▶ ${q.id && q.id !== id ? `第${LECTURE_BY_ID[q.id]?.n}講 ` : ""}${ts(q.t)}</button><span class="sq-ja">${esc(q.ja)}</span></div>`).join("")}</div>`;
}
// ---------- 画中画视频：页面角落的小窗口，可拖动，滚动时一直在 ----------
let pip = null; // {el, player, vid, lec}
let clipRate = 0; // 正在播的切片指定的速度；0 = 用小窗口自己的速度（默认 1×，可放慢到 0.75× / 0.5×，不提供加速）
const pipRate = () => X.pref.get("pipRate", 1);
function applyRate() {
  if (!pip) return;
  const r = clipRate || pipRate();
  pip.el.querySelector("[data-pr]").textContent = `${r}×`;
  try { if (pip.player?.getPlaybackRate && pip.player.getPlaybackRate() !== r) pip.player.setPlaybackRate(r); } catch {}
}
export function pipOpen(lecId, t) {
  const lec = LECTURE_BY_ID[lecId]; if (!lec) return;
  if (!pip) {
    const el = document.createElement("div");
    el.className = "pip" + (X.pref.get("pipBig", false) ? " big" : "");
    const pos = X.pref.get("pipPos", null);
    if (pos) Object.assign(el.style, { left: pos.x + "px", top: pos.y + "px", right: "auto", bottom: "auto" });
    el.innerHTML = `<div class="pip-h"><span class="pip-t"></span><button data-pr title="播放速度（听不清就放慢）"></button><button data-pz title="放大 / 缩小">⤢</button><button data-px title="关闭">×</button></div><div class="pip-v"><div id="pipPlayer"></div></div>`;
    document.body.appendChild(el);
    pip = { el, player: null, vid: null, lec: null };
    // 拖动标题栏移动位置，记住位置
    const h = el.querySelector(".pip-h");
    h.onpointerdown = (e) => {
      if (e.target.closest("button")) return;
      const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      h.setPointerCapture(e.pointerId); el.classList.add("drag");
      h.onpointermove = (m) => {
        const x = Math.max(0, Math.min(innerWidth - r.width, m.clientX - dx)), y = Math.max(0, Math.min(innerHeight - 40, m.clientY - dy));
        Object.assign(el.style, { left: x + "px", top: y + "px", right: "auto", bottom: "auto" });
      };
      h.onpointerup = () => { h.onpointermove = null; el.classList.remove("drag"); const b = el.getBoundingClientRect(); X.pref.set("pipPos", { x: Math.round(b.left), y: Math.round(b.top) }); };
    };
    el.querySelector("[data-px]").onclick = pipClose;
    el.querySelector("[data-pr]").onclick = () => { const a = [0.5, 0.75, 1], c = clipRate || pipRate(); clipRate = 0; X.pref.set("pipRate", a[(a.indexOf(c) + 1) % a.length]); applyRate(); };
    el.querySelector("[data-pz]").onclick = () => { el.classList.toggle("big"); X.pref.set("pipBig", el.classList.contains("big")); };
  }
  pip.el.querySelector(".pip-t").textContent = `${SUBJECT_BY_ID[lec.subject].title} 第${lec.n}講 · 从 ${ts(t)} 播放`;
  if (pip.player?.loadVideoById) {
    if (pip.vid === lec.video) { pip.player.seekTo(t, true); pip.player.playVideo(); }
    else pip.player.loadVideoById({ videoId: lec.video, startSeconds: t });
  } else {
    X.loadYT().then(() => {
      pip.player = new YT.Player("pipPlayer", { videoId: lec.video, playerVars: { start: Math.floor(t), autoplay: 1, rel: 0, playsinline: 1 },
        events: { onReady: (e) => { applyRate(); e.target.playVideo(); }, onStateChange: (e) => { if (e.data === 1) applyRate(); } } });
    });
  }
  pip.vid = lec.video; pip.lec = lecId; applyRate();
}
export function pipClose() { if (!pip) return; try { pip.player?.destroy(); } catch {} pip.el.remove(); pip = null; }
// 原声切片：从 t 播到 end 自动停；返回 Promise（播完、被 stopClip 打断或小窗口被关掉时 resolve）
let clipTok = 0;
export function playClip(lecId, t, end, rate = 1) {
  const my = ++clipTok;
  clipRate = rate;
  pipOpen(lecId, t);
  return new Promise((done) => {
    const resolve = () => { if (my === clipTok) { clipRate = 0; applyRate(); } done(); };
    const iv = setInterval(() => {
      if (my !== clipTok || !pip) { clearInterval(iv); return resolve(); }
      const ct = pip.player?.getCurrentTime?.();
      if (ct != null && ct >= end) { try { pip.player.pauseVideo(); } catch {} clearInterval(iv); resolve(); }
    }, 300);
  });
}
export function stopClip() { clipTok++; clipRate = 0; try { pip?.player?.pauseVideo?.(); } catch {} }
// 学习页、复习页里所有「▶ 时间」都走这里
export function bindPip(root) {
  root.addEventListener("click", (e) => { const b = e.target.closest("[data-pv]"); if (b) { e.preventDefault(); clipRate = 0; pipOpen(b.dataset.pv, +b.dataset.pt); }
    // 术语：点词朗读，点＋进复习
    const s = e.target.closest("[data-tsay]"); if (s) speak(s.dataset.tsay, { rate: 0.8 });
    const a = e.target.closest("[data-tadd]");
    if (a) { const c = a.closest(".term"), ja = a.dataset.tadd; toggleTerm(a.dataset.tlec, { ja, yomi: c.querySelector("i")?.textContent || "", zh: c.querySelector(".tz").textContent }); a.textContent = hasTerm(ja) ? "✓" : "＋"; a.classList.toggle("on", hasTerm(ja)); }
  });
  // 展开「老师原话」时才加假名（平时折叠着，不浪费）
  root.addEventListener("toggle", (e) => { if (e.target.open && e.target.matches?.(".st-src")) dress(e.target.querySelectorAll(".sq-ja"), { title: "", book: bookOf(root.dataset.lec || "") }); }, true);
}

const termsHtml = (terms, id) => terms?.length ? `<div class="st-terms">${terms.map((t) => { const on = hasTerm(t.ja);
  return `<span class="term"><b lang="ja" data-tsay="${X.esc(t.ja)}" title="点一下朗读">${X.esc(t.ja)}</b>${t.yomi ? `<i lang="ja">${X.esc(t.yomi)}</i>` : ""}<span class="tz">${X.esc(t.zh)}</span><button class="${on ? "on" : ""}" data-tadd="${X.esc(t.ja)}" data-tlec="${id}" title="加入术语本 / 移出（顶栏「术语」里看全部）">${on ? "✓" : "＋"}</button></span>`; }).join("")}</div>` : "";
// 更正：老师口误、说得太绝对、或讲课后法律改了的地方（人工对照条文核过，写明依据）。一直显示，不能隐藏；判答案时也按更正来
export const fixHtml = (f) => f?.zh ? `<div class="st-cor"><b>⚠ 更正</b>${X.mdHtml(f.zh)}${f.src ? `<div class="st-cor-src">依据：${X.esc(f.src)}</div>` : ""}</div>` : "";
// 2025-06-01 起「懲役」「禁錮」合并为「拘禁刑」：讲义・笔记・论证卡是之前录的，出现旧词的地方自动提醒
const KOKIN = { zh: "「懲役」「禁錮」是旧法的用语，2025年6月1日起合并为**「拘禁刑」（こうきんけい）**。现行刑法条文里已经没有这两个词，答题时写「拘禁刑」。", src: "刑法9条・12条（现行）" };
const isOldLaw = (t) => /懲役|禁錮/.test(t) && !/拘禁刑/.test(t);
export const oldLawMark = (els) => els.forEach((el) => { if (isOldLaw(el.textContent) && !el.querySelector(".st-cor")) el.insertAdjacentHTML("beforeend", fixHtml(KOKIN)); });
const bzHtml = (bz) => bz && !X.pref.get("hideBz", false) ? `<div class="st-bz"><span class="bz-tag">讲义以外补充 · 未经老师确认</span>${X.mdHtml(bz)}</div>` : "";

// ---------- 一步的 HTML ----------
export function stepHtml(id, st, R, active, n) {
  const { esc, mdHtml } = X;
  const head = st.first ? `<div class="st-sec"><span>${esc(st.sec.title)}</span><i>${esc(st.sec.zh || "")}</i></div>` : "";
  const src = `<details class="st-src"><summary>老师原话</summary>${quotesHtml(id, st.quotes)}</details>`;
  // 生成时交叉核对没通过的（tools/study-gen.mjs 留下的 check）：照样显示，但提醒以老师原话为准
  const warn = st.check ? `<div class="st-chk" title="Gemini 交叉核对两轮修正后仍没通过的地方">⚠ 交叉核对没通过：${esc(st.check)}　请以下面的老师原话为准</div>` : "";
  if (st.k === "say" || st.k === "intro") {
    return `${head}<div class="st st-say">${st.k === "intro" ? `<div class="st-lab">这一讲的位置</div>` : ""}${warn}<div class="md">${mdHtml(st.zh)}</div>${fixHtml(st.fix)}${termsHtml(st.terms, id)}${bzHtml(st.bz)}${src}</div>`;
  }
  const r = R.res[st.sk], a = R.ans[st.sk] || {};
  const out = st.k === "out";
  const lab = out ? `<div class="st-lab out">用日语说</div>` : `<div class="st-lab ask">想一想</div>`;
  let body;
  if (r == null && active) {
    body = `<textarea class="st-in" id="stIn" placeholder="${out ? "用日语写（不会的词可以先用中文）。Ctrl+Enter 提交" : "用自己的话回答，中文日语都可以。Ctrl+Enter 提交"}">${esc(a.draft || "")}</textarea>
      <div class="st-btns">${ENV.api != null ? `<button class="act" data-check>提交</button>` : `<span class="muted small">没开本地服务，AI 不能判断；可以先自己想，再看答案</span>`}<button data-show>不会，看答案</button></div>`;
  } else if (r != null) {
    body = `${a.a ? `<div class="st-mine"><span class="muted small">你的回答</span><div>${esc(a.a)}</div></div>` : ""}
      ${a.fb ? `<div class="st-fb fb-${r}"><b>${RL[r][0]} ${RL[r][1]}</b>${mdHtml(a.fb)}${a.again ? `<div class="st-again"><span class="muted small">换个说法</span>${mdHtml(a.again)}</div>` : ""}${a.fix ? `<div class="st-fix"><span class="muted small">改一下你的日语</span><div lang="ja">${esc(a.fix)}</div></div>` : ""}${a.lang ? `<div class="muted small">${esc(a.lang)}</div>` : ""}</div>` : `<div class="st-fb fb-${r}"><b>${RL[r][0]} ${a.self ? "自己判断：" : ""}${RL[r][1]}</b></div>`}
      <div class="st-key">${out ? `<span class="muted small">参考日语（书面体）</span><div lang="ja" class="ja-ref">${esc(st.ja)}</div>${st.key?.length ? `<div class="kw">${st.key.map((k) => `<span lang="ja">${esc(k)}</span>`).join("")}</div>` : ""}` : `<span class="muted small">参考答案</span>${mdHtml(st.a)}`}${fixHtml(st.fix)}</div>
      <details class="st-src" ${r !== "good" ? "open" : ""}><summary>老师原话</summary>${quotesHtml(id, st.quotes)}</details>`;
  } else body = n != null ? `<div class="st-btns"><span class="muted small">跳过了</span><button data-goto="${n}">现在回答</button></div>` : "";
  return `${head}<div class="st st-${st.k} ${r ? "answered" : ""}">${lab}${warn}<div class="st-q">${mdHtml(st.q)}</div>${body}</div>`;
}

// 答完一步：记结果，答错・不全的进次日复习；日语输出不论对错都进复习（对的 3 天后）。
// light（档 5 以上的铺垫・过渡讲）：不往背诵池里塞，只有答错・不全的进次日确认
export function record(id, st, r, extra, { light = false } = {}) {
  const R = rec(id);
  R.res[st.sk] = r;
  R.ans[st.sk] = { ...(R.ans[st.sk] || {}), ...extra, at: Date.now() }; // at：薄弱点档案按最近 14 天取（tools/profile.mjs）
  delete R.ans[st.sk].draft;
  studyTick(id);
  const k = `${id}#${st.sk}`;
  if (r !== "good" || (st.k === "out" && !light)) srev()[k] = { due: addDays(r === "good" ? 3 : 1), iv: r === "good" ? 3 : 1, n: 0 };
  X.save();
}

export async function check(id, st, answer) {
  const r = await fetch(apiUrl("/api/study-check"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lecture: id, s: st.s, i: st.i, answer }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.r) throw new Error(d.error || r.status);
  return d;
}

// ---------- 单讲 4 步流水线 ----------
export const STAGES = [["say", "① 中文懂法"], ["read", "② 听读日语"], ["out", "③ 日语输出"], ["quiz", "④ ○× 收尾"]];
const STAGE_TIP = { say: "中文对话把条文趣旨、要件效果弄懂，每步可展开老师原话", read: "过术语 → 规范句慢速 → 常速 → 老师原声，由慢到快；笔记有假名，点词看意思",
  out: "用である体写 1–2 句核心规范，AI 对照老师原话", quiz: "本讲老师讲义的 ○× 题，错题明天进复习" };
// 笔记：按带时间点的「## 标题 [m:ss]」切节；中文笔记按时间点对到日文的节上
function noteSecs(md, lv = /^##\s/) {
  const out = []; let cur = null;
  for (const ln of String(md || "").split("\n")) {
    if (lv.test(ln)) { cur = { title: ln.replace(/^#+\s*/, ""), body: "" }; const m = ln.match(/\[(\d{1,2}):(\d{2})\]/); cur.t = m ? +m[1] * 60 + +m[2] : null; out.push(cur); }
    else if (cur) cur.body += ln + "\n"; else (out[0] ||= (cur = { title: "", body: "", t: null })).body += ln + "\n";
  }
  return out;
}
function zhFor(ja, zh) {
  const js = ja.map((x) => x.t), res = ja.map(() => []);
  let timed = false;
  for (const z of zh) {
    if (!z.body.trim()) continue; // 只有标题的（「逐个主题讲解」）
    if (z.t == null) {
      // 没有时间点：在正文之前的（「一句话抓住本讲」）对「本講の要点」，之后的（易混淆・术语・自测）对最后一节
      if (!timed && ja[0]?.t == null) res[0].push(z); else if (timed && ja.length) res[ja.length - 1].push(z);
      continue;
    }
    timed = true;
    let k = -1; js.forEach((t, i) => { if (t != null && t <= z.t + 1) k = i; });
    if (k >= 0) res[k].push(z);
  }
  return res;
}
export function lectureFinish(id) {
  const R = rec(id);
  studyTick(id); // 先记时间再标完成（标了完成就不再往这一讲上加时间）
  R.done = true; R.finished ||= X.today(); R.stage = "quiz"; R.st = { ...(R.st || {}), quiz: true };
  X.save();
  setTimeout(() => studyAhead(), 1500); // 自动续杯：学完一讲，后台静默补后面缺的脚本（等学习记录先存到本机服务）
}

// 从别处直接打开某一步（首页「先听规范句」用）
let openStage = null;
export function openAt(id, stage) { openStage = { id, stage }; location.hash = `#/l/${id}`; }
export async function viewStudy(id) {
  const { app, esc } = X;
  const lec = LECTURE_BY_ID[id];
  if (!lec) { location.hash = "#/"; return; }
  const s = SUBJECT_BY_ID[lec.subject];
  app.innerHTML = `<div class="lec-head"><a class="link" href="#/">← 今天</a><span class="no">${s.title} 第${lec.n}講</span><h1>${esc(lec.title)}</h1>
    <a class="link small" href="#/lv/${id}" title="不管模式，直接看这一讲的视频、笔记（传统界面）">传统界面看这一讲</a></div>
    <div class="study-ai" id="sa" data-lec="${id}"><div class="empty">读取中…</div></div>`;
  let doc = null, data = null, core = null;
  try { [doc, data, core] = await Promise.all([loadStudy(id).catch(() => null), loadLecture(id).catch(() => null), loadCore().catch(() => null)]); } catch {}
  const box = X.$("#sa");
  if (!box) return;
  // 出处徽章：档 1–4 是有出处的重点；档 5 以上是铺垫・过渡讲（轻节奏：不强制日语输出，只有答错的进复习）
  // 入门地基（ce.base）不走轻节奏：老师自己划的「基本・総論」部分，后面每一讲都要用
  const ce = core?.list?.find((x) => x.id === id), base = ce?.base && core.base?.[lec.subject], light = !base && (!ce || ce.tier >= 5);
  X.$(".lec-head h1")?.insertAdjacentHTML("afterend", base
    ? `<span class="lec-badge key" title="第${base.from}–${base.to}講 ${esc(base.zh)}。出处：第${LECTURE_BY_ID[base.src.id].n}講 ${ts(base.src.t)} 老师原话「${esc(base.src.ja)}」">入门地基</span>` : light
    ? `<span class="lec-badge base" title="${esc(ce?.why ? `有出处但没到重点档：${ce.why}` : "rank.json 里没有这一讲的重点出处")}">体系基础·非重点</span>`
    : `<span class="lec-badge key" title="入选依据（rank.json 的出处）· 档 ${ce.tier}">${esc(ce.why || `档 ${ce.tier}`)}</span>`);
  const recOpt = { light };
  const all = doc ? flat(doc) : [];
  const s1 = all.filter((x) => x.k !== "out"), s3 = all.filter((x) => x.k === "out");
  const R = rec(id);
  R.st ||= {};
  studyMark();
  if (openStage?.id === id) { R.stage = openStage.stage; if (R.finished) R.listen = { n: (R.listen?.n || 0) + 1, last: X.today() }; X.save(); }
  const auto0 = openStage?.id === id && openStage.stage === "read"; openStage = null;
  if (!R.stage || !STAGES.some(([k]) => k === R.stage)) R.stage = "say";
  R.pos = Math.min(R.pos || 0, s1.length); R.opos = Math.min(R.opos || 0, s3.length);
  let mapOpen = false;

  const jaOpt = { title: `${s.title} 第${lec.n}講「${lec.title}」`, book: bookOf(id) };
  const nextStage = (k) => { const i = STAGES.findIndex(([x]) => x === k); return STAGES[i + 1]?.[0]; };
  const setStage = (k, auto) => { stopAll(); studyTick(id); R.stage = k; mapOpen = false; X.save(); render(true); if (auto && k === "read" && !fresh.some((t) => !t.done)) setTimeout(() => runAuto(), 300); }; // 有没过的新术语时先过术语，不急着放声音
  const stopAll = () => { readTok++; stopSpeak(); stopClip(); box.querySelectorAll(".reading").forEach((e) => e.classList.remove("reading")); };
  const tabs = () => `<div class="pl-tabs">${STAGES.map(([k, name]) => `<button class="pl-tab ${R.stage === k ? "on" : ""} ${R.st[k] ? "ok" : ""}" data-stage="${k}" title="${STAGE_TIP[k]}">${R.st[k] ? "✓ " : ""}${name}</button>`).join("")}
    ${R.finished ? `<span class="pl-done">这一讲已完成 · ${R.finished}</span>` : `<span class="muted small" title="按你最近的实际速度估的，学着学着会自己校准">还要约 ${leftMin(X.state(), id, speed(X.state()))} 分钟 · 随时可以停</span>`}<a class="act small pl-go" href="#/go" title="按今天的队列去下一件事">继续今天 →</a></div>`;
  const noScript = () => `<div class="empty">这一讲的对话脚本还没生成（只比学习进度超前几讲，在后台自动续杯）。
    <div class="gen-box" data-genbox>${ENV.api != null ? `<button class="gen-go" data-gen>⚡ 立即生成这一讲<small>后台运行，约 5–10 分钟，生成完自动打开</small></button>`
      : `<span class="muted small">要在电脑上开着本地服务才能生成。</span>`}</div>
    也可以先 <a class="link" href="#/lv/${id}">用传统界面看视频和笔记</a>，再回来做 ② 听读日语 和 ④ ○×；学完后点下面标记完成。
    <div class="st-btns" style="justify-content:center"><button class="act" data-skip-stage>${R.stage === "say" ? "已经懂了，进入 ② 听读日语" : "跳过，进入 ④ ○×"}</button></div></div>`;

  // ---------- ① / ③：对话流（①讲解・提问，③日语输出） ----------
  const feed = (list, key, doneHtml) => {
    const pos = R[key];
    const shown = list.slice(0, pos + 1), cur = list[pos], done = pos >= list.length;
    const nAsk = list.filter((x) => x.k === "ask" || x.k === "out").length, nDone = list.filter((x) => R.res[x.sk] != null).length;
    const map = () => `<div class="sa-map">${doc.sections.map((sec, si) => {
      const row = list.map((st, n) => [st, n]).filter(([st]) => st.s === si || (si === 0 && st.k === "intro"));
      return row.length ? `<div class="sm-sec"><div class="sm-h">${esc(sec.title)}</div><div class="sm-row">${row.map(([st, n]) => {
        const r = R.res[st.sk], t = st.k === "ask" ? "问" : st.k === "out" ? "日" : "讲";
        return `<button class="sm-st ${n === pos ? "cur" : ""} ${n > pos ? "later" : ""} ${r ? "r-" + r : ""}" data-goto="${n}" title="第 ${n + 1} 步：${esc((st.zh || st.q || "").slice(0, 40))}">${t}</button>`; }).join("")}</div></div>` : ""; }).join("")}
      <div class="muted small">讲＝讲解　问＝提问　日＝用日语说　·　绿＝答对　黄＝部分对　红＝没答到　·　进度自动保存</div></div>`;
    return `<div class="sa-bar"><div class="sa-prog"><i style="width:${Math.round((Math.min(pos, list.length) / Math.max(1, list.length)) * 100)}%"></i></div>
        <button class="sa-nav" data-prev ${pos <= 0 ? "disabled" : ""} title="回到上一步（←）">‹ 上一步</button>
        <button class="sa-nav sa-cur" data-map title="步骤目录">第 ${Math.min(pos + 1, list.length)} / ${list.length} 步 ▾</button>
        <button class="sa-nav" data-fwd ${done ? "disabled" : ""} title="下一步（→）；提问没答时 = 跳过">${cur && (cur.k === "ask" || cur.k === "out") && R.res[cur.sk] == null ? "跳过 ›" : "下一步 ›"}</button>
        <span class="muted small">已答 ${nDone}/${nAsk}</span>
        <button class="sa-nav" data-video title="打开老师视频小窗口">▶ 视频</button>
        <label class="small muted sa-opt"><input type="checkbox" id="hideBz" ${X.pref.get("hideBz", false) ? "checked" : ""}> 隐藏讲义以外补充</label>
        ${mapOpen ? map() : ""}</div>
      <div class="sa-feed">${shown.map((st, n) => `<div class="st-wrap" id="st-${n}">${stepHtml(id, key === "opos" ? { ...st, first: true } : st, R, n === pos, n)}</div>`).join("")}
        ${done ? doneHtml : ""}
        ${!done && cur && (cur.k === "say" || cur.k === "intro") ? `<div class="st-btns st-next"><button class="act" data-next>懂了，继续 →</button><span class="muted small">空格 / Enter</span></div>` : ""}
      </div>`;
  };
  const bindFeed = (list, key) => {
    const goTo = (n) => { if (n > R[key]) studyTick(id); R[key] = Math.max(0, Math.min(list.length, n)); mapOpen = false; X.save(); render(true); };
    box.querySelector("#hideBz").onchange = (e) => { X.pref.set("hideBz", e.target.checked); render(); };
    box.querySelector("[data-next]")?.addEventListener("click", () => goTo(R[key] + 1));
    box.querySelector("[data-prev]").onclick = () => goTo(R[key] - 1);
    box.querySelector("[data-fwd]").onclick = () => goTo(R[key] + 1);
    box.querySelector("[data-map]").onclick = () => { mapOpen = !mapOpen; render(); };
    box.querySelector("[data-video]").onclick = () => { const st = list[Math.min(R[key], list.length - 1)]; pipOpen(id, st?.quotes?.[0]?.t || 0); };
    box.querySelectorAll("[data-goto]").forEach((b) => (b.onclick = () => goTo(+b.dataset.goto)));
    const st = list[R[key]], ta = box.querySelector("#stIn");
    if (ta) {
      ta.oninput = () => { R.ans[st.sk] = { ...(R.ans[st.sk] || {}), draft: ta.value }; if (Date.now() - lastAct > 60e3) studyTick(id); }; // 写得久也按实际时间记
      const go = async () => {
        const v = ta.value.trim(); if (!v) return ta.focus();
        const b = box.querySelector("[data-check]"); b.disabled = true; b.textContent = "AI 对照老师原话中…";
        try { const d = await check(id, st, v); record(id, st, d.r, { a: v, fb: d.fb, again: d.again, fix: d.fix, lang: d.lang }, recOpt); R[key]++; render(true); }
        catch (e) { b.disabled = false; b.textContent = "提交"; X.toast("出错了：" + (e.message || e), 3000); }
      };
      box.querySelector("[data-check]")?.addEventListener("click", go);
      ta.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } };
      box.querySelector("[data-show]").onclick = () => {
        const el = box.querySelector(`#st-${R[key]} .st-btns`);
        el.outerHTML = `<div class="st-key">${st.k === "out" ? `<span class="muted small">参考日语</span><div lang="ja" class="ja-ref">${esc(st.ja)}</div>` : `<span class="muted small">参考答案</span>${X.mdHtml(st.a)}`}${fixHtml(st.fix)}${quotesHtml(id, st.quotes)}</div>
          <div class="st-btns"><span class="muted small">对照之后：</span><button data-sg="good">我答对了</button><button data-sg="partial">对了一部分</button><button data-sg="miss">没答到 / 不会</button></div>`;
        dress(box.querySelectorAll(`#st-${R[key]} .ja-ref, #st-${R[key]} .sq-ja`), jaOpt);
        box.querySelectorAll(`#st-${R[key]} .ja-ref`).forEach((x) => (x.onclick = () => speak(jaText(x), { rate: rate() })));
        box.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => { record(id, st, b.dataset.sg, { a: ta.value.trim(), self: true }, recOpt); R[key]++; render(true); }));
      };
      setTimeout(() => ta.focus({ preventScroll: true }), 50);
    }
    box.querySelectorAll(".ja-ref").forEach((el) => { el.title = "点词看意思，点其他地方朗读"; el.onclick = () => speak(jaText(el), { rate: rate() }); });
    dress(box.querySelectorAll(".ja-ref"), jaOpt);
    box.querySelectorAll(".st-cor, .st-bz").forEach((el) => linkLaws(el, lectureLaw(lec)));
  };

  // ---------- ②：听读日语 ----------
  let readTok = 0;
  const notesJa = noteSecs(data?.notes?.ja), notesZh = zhFor(notesJa, noteSecs(data?.notes?.zh, /^#{2,3}\s/));
  // 核心片段：③ 里前两个「用日语说」引用的老师原话（30–60 秒）
  const clips = s3.slice(0, 2).map((st) => st.quotes?.[0]).filter(Boolean).map((q) => {
    let end = Math.min(q.t1, q.t + 60); if (end - q.t < 25) end = q.t + 30;
    return { t: q.t, end, ja: q.ja };
  });
  const norms = s3.filter((st) => st.ja);
  // 朗读速度：默认 0.75×，最快 1×（听清楚比听得快重要，不提供加速）
  const RATES = [0.6, 0.75, 0.9, 1], SLOW = 0.7;
  const rate = () => { const r = X.pref.get("ttsRate", 0.75); return RATES.includes(r) ? r : 1; };
  const terms = lectureTerms(id, doc), fresh = terms.filter((t) => !t.known);
  const termBox = () => !terms.length ? "" : `<section class="rd-box rd-terms"><h3>本讲术语 <span class="muted small">新的 ${fresh.length} 个${terms.length > fresh.length ? ` · 学过或已在复习里 ${terms.length - fresh.length} 个` : ""}</span></h3>
      <div id="tmDrill">${fresh.length ? `<div class="st-btns"><button class="act" data-drill>过一遍术语（每组 ${GROUP} 个，随时可停）</button><span class="muted small">先认得词，再听句子会轻松很多。没记住的会进复习</span></div>` : `<div class="tc-ok small">这一讲的术语都过过了 ✓</div>`}</div>
      <details class="tm-all"><summary class="muted small">术语表（点词朗读，点 ＋ 加入复习）</summary>${termsHtml(terms, id)}<div class="small"><a class="link" href="#/terms">我加入的全部术语 →</a></div></details></section>`;
  const normBox = () => !norms.length ? "" : `<section class="rd-box rd-norms"><h3>规范句 <span class="muted small">书面体・である調，③ 要自己写的就是这几句。先听慢的，再听常速</span></h3>
      ${norms.map((n, i) => `<div class="rd-n"><p class="rd-s" lang="ja">${esc(n.ja)}</p><div class="rd-acts"><button data-ns="${i}:${SLOW}">▶ 慢</button><button data-ns="${i}:1">▶ 常速</button><span class="muted small">${esc(String(n.q || "").replace(/[*#]/g, ""))}</span></div></div>`).join("")}</section>`;
  const clipBox = () => !clips.length ? "" : `<section class="rd-box"><h3>老师原声（核心片段）<span class="muted small">口语，比规范句难：先 0.75× 看着字幕听，再 1×；听懂了可以遮住字幕再来一遍</span></h3>
      ${clips.map((c, i) => `<div class="rd-clip" data-clip="${i}"><button class="sq-t" data-play-clip="${i}:0.75">▶ 0.75×</button><button class="sq-t" data-play-clip="${i}:1">▶ 1×</button><button class="sq-t" data-mask>遮字幕</button><span class="muted small">${ts(c.t)}–${ts(c.end)}</span><div lang="ja" class="rd-ct">${esc(c.ja)}</div></div>`).join("")}</section>`;
  const readHtml = () => {
    if (!data?.notes?.ja) return `<div class="empty">这一讲还没有日文笔记。</div>`;
    const secs = notesJa.map((sec, i) => `<section class="rd-box rd-sec" data-sec="${i}">${sec.title ? `<h3>${X.mdHtml(sec.title).replace(/^<p>|<\/p>\s*$/g, "")}</h3>` : ""}
        <div class="md rd-body" lang="ja">${X.mdHtml(sec.body)}</div>
        <div class="rd-acts"><button data-say-sec="${i}">🔊 朗读这一节</button>${notesZh[i]?.length ? `<button data-zh="${i}">中文对照</button>` : ""}</div>
        <div class="rd-zh md" hidden>${notesZh[i]?.map((z) => `<h4>${esc(z.title)}</h4>${X.mdHtml(z.body)}`).join("") || ""}</div></section>`);
    return `<div class="rd-bar"><button class="act" data-auto>▶ 自动听（由慢到快）</button><button data-stop>■ 停</button>
        <span class="muted small">朗读速度</span>${RATES.map((r) => `<button class="rd-rate ${rate() === r ? "on" : ""}" data-rate="${r}">${r}×</button>`).join("")}${furiBar()}
        <span class="rd-pass small" id="rdPass"></span>
        <span class="muted small rd-hint">${ENV.api != null ? "点<b>词</b>看读音和意思，点句子其他地方朗读，点「中文对照」看翻译。" : "假名和点词要在电脑上开着本地服务。"}朗读：${ttsKind() === "edge" ? "Edge 日语神经语音" : ttsKind() === "browser" ? "浏览器自带日语朗读（开本地服务后改用神经语音）" : "这个浏览器不能朗读"}。自动顺序：规范句慢速 → 规范句常速 → 本讲要点 → 老师原声 0.75× → 1×</span></div>
      ${termBox()}${normBox()}${secs[0] || ""}${clipBox()}${secs.slice(1).join("")}
      <div class="st st-end"><b>读完了吗？</b><div class="muted small">下一步用日语自己写出核心规范。</div>
        <div class="st-btns"><button class="act" data-read-done>进入 ③ 日语输出 →</button></div></div>`;
  };
  // 朗读一个元素：高亮，读完去掉；每读一句记一次时间（自动听的时候没有别的操作，不记就漏了）
  const sayEl = async (el, my, r = rate()) => {
    if (my !== readTok) return;
    box.querySelectorAll(".reading").forEach((e) => e.classList.remove("reading"));
    el.classList.add("reading"); el.scrollIntoView({ block: "center", behavior: "smooth" });
    await speak(jaText(el), { rate: r });
    el.classList.remove("reading");
    if (my === readTok) studyTick(id);
  };
  const units = (root) => [...root.querySelectorAll("li, p")].filter((e) => !e.querySelector("li, p") && plain(jaText(e)));
  const pass = (t) => { const el = box.querySelector("#rdPass"); if (el) el.textContent = t; };
  const runAuto = async () => {
    stopAll(); const my = ++readTok, ns = [...box.querySelectorAll(".rd-norms .rd-s")];
    for (const [name, r] of [["第 1 遍 · 规范句慢速", SLOW], ["第 2 遍 · 规范句常速", 1]]) { if (my === readTok && ns.length) pass(name); for (const el of ns) await sayEl(el, my, r); }
    if (my === readTok) pass("本讲要点");
    const first = box.querySelector('[data-sec="0"] .rd-body');
    for (const el of first ? units(first) : []) await sayEl(el, my);
    for (const [i, c] of clips.entries()) for (const r of [0.75, 1]) {
      if (my !== readTok) return;
      pass(`老师原声 ${i + 1}/${clips.length} · ${r}×`);
      const el = box.querySelector(`[data-clip="${i}"]`); el?.classList.add("reading"); el?.scrollIntoView({ block: "center", behavior: "smooth" });
      await playClip(id, c.t, c.end, r); el?.classList.remove("reading"); if (my === readTok) studyTick(id);
    }
    if (my === readTok) { pass("听完一轮了"); R.st.read = true; X.save(); box.querySelector("[data-read-done]")?.scrollIntoView({ block: "center", behavior: "smooth" }); }
  };
  const bindRead = () => {
    box.querySelectorAll(".rd-box").forEach((el) => linkLaws(el, lectureLaw(lec)));
    box.querySelector("[data-auto]")?.addEventListener("click", runAuto);
    box.querySelector("[data-stop]")?.addEventListener("click", stopAll);
    box.querySelectorAll("[data-rate]").forEach((b) => (b.onclick = () => { X.pref.set("ttsRate", +b.dataset.rate); box.querySelectorAll("[data-rate]").forEach((x) => x.classList.toggle("on", x === b)); }));
    box.querySelectorAll("[data-play-clip]").forEach((b) => (b.onclick = () => { stopAll(); const [i, r] = b.dataset.playClip.split(":"), c = clips[+i]; playClip(id, c.t, c.end, +r).then(() => studyTick(id)); }));
    box.querySelectorAll("[data-mask]").forEach((b) => (b.onclick = () => { const on = b.closest(".rd-clip").classList.toggle("masked"); b.textContent = on ? "看字幕" : "遮字幕"; }));
    box.querySelectorAll("[data-ns]").forEach((b) => (b.onclick = () => { stopAll(); const [i, r] = b.dataset.ns.split(":"); sayEl(box.querySelectorAll(".rd-norms .rd-s")[+i], ++readTok, +r); }));
    box.querySelector("[data-drill]")?.addEventListener("click", () => {
      stopAll();
      const todo = fresh.filter((t) => !t.done), D = box.querySelector("#tmDrill");
      const round = () => {
        const g = todo.filter((t) => !t.done).slice(0, GROUP);
        const say = (h) => { D.innerHTML = h; };
        if (!g.length) return say(`<div class="tc-ok">本讲术语过完了 ✓</div>`);
        drill(D, g, { two: true, onGrade: (t, v) => { t.done = true; if (v === 2) (R.tk ||= []).push(t.ja); else addTerm(id, { ja: t.ja, yomi: t.yomi, zh: t.zh }); studyTick(id); X.save(); },
          onDone: () => { const n = todo.filter((t) => !t.done).length; say(n ? `<div class="st-btns"><button class="act" data-more>下一组（还有 ${n} 个）</button><span class="muted small">先听句子也行，回头再来</span></div>` : `<div class="tc-ok">本讲术语过完了 ✓ 没记住的明天开始复习</div>`); D.querySelector("[data-more]")?.addEventListener("click", round); } });
      };
      round();
    });
    box.querySelectorAll("[data-say-sec]").forEach((b) => (b.onclick = async () => { stopAll(); const my = ++readTok; for (const el of units(box.querySelector(`[data-sec="${b.dataset.saySec}"] .rd-body`))) await sayEl(el, my); }));
    box.querySelectorAll("[data-zh]").forEach((b) => (b.onclick = () => { const z = b.closest(".rd-sec").querySelector(".rd-zh"); z.hidden = !z.hidden; b.textContent = z.hidden ? "中文对照" : "收起中文"; }));
    box.querySelector("[data-read-done]")?.addEventListener("click", () => { R.st.read = true; setStage("out"); });
    oldLawMark(box.querySelectorAll(".rd-sec"));
    // 假名・点词：按节分组（点词查意思时一节一起查）
    box.querySelectorAll(".rd-sec .rd-body").forEach((root) => dress([...root.querySelectorAll("li, p, td, th, h3, h4, h5")].filter((e) => !e.querySelector("li, p")), jaOpt));
    dress(box.querySelectorAll(".rd-sec > h3"), jaOpt);
    dress(box.querySelectorAll(".rd-norms .rd-s"), jaOpt); dress(box.querySelectorAll(".rd-ct"), jaOpt);
    // 点一句朗读（条文链接、按钮、词除外）
    box.querySelectorAll(".rd-body, .rd-n").forEach((root) => root.addEventListener("click", (e) => {
      if (e.target.closest("a, button, .jt-x")) return;
      const el = e.target.closest("li, p"); if (!el || !root.contains(el)) return;
      stopAll(); sayEl(el, ++readTok);
    }));
  };

  // ---------- ④：○× ----------
  const qs = data?.quiz || [];
  const S = X.state(); S.quiz ||= {};
  const qk = (i) => `${id}#${i}`;
  let qres = {};
  const quizHtml = () => !qs.length ? `<div class="empty">这一讲没有 ○× 题。<div class="st-btns" style="justify-content:center"><button class="act" data-finish>完成这一讲 ✓</button></div></div>`
    : `<div class="row"><span id="qScore" class="muted small">按 <kbd>O</kbd> / <kbd>X</kbd> 回答当前题。答错的明天进复习</span></div>
      ${qs.map((q, i) => `<div class="card quiz ${qres[i] == null ? "" : qres[i] ? "right" : "wrong"}" data-qi="${i}"><div class="qq"><span class="qn">${i + 1}</span><span lang="ja">${esc(q.q)}</span></div>
        <div class="meta">${q.t != null ? `<button class="sq-t" data-pv="${id}" data-pt="${q.t}">▶ ${ts(q.t)}</button>` : ""}<span class="sp"></span>
          <span class="ox"><button data-ox="1">○</button><button data-ox="0">×</button></span></div>
        <div class="slot">${qres[i] == null ? "" : `<div class="why"><b>${qres[i] ? "正解" : "不正解"}</b>　答案是 ${q.a ? "○" : "×"}。<span lang="ja">${esc(q.why)}</span></div>`}</div></div>`).join("")}
      ${Object.keys(qres).length === qs.length ? `<div class="st st-end"><b>○× 做完了：${Object.values(qres).filter(Boolean).length} / ${qs.length}</b><div class="st-btns"><button class="act" data-finish>完成这一讲 ✓</button></div></div>` : ""}`;
  const answerQ = (i, v) => {
    if (qres[i] != null) return;
    const right = qs[i].a === v; qres[i] = right;
    const st = (S.quiz[qk(i)] ||= { n: 0, ok: 0 });
    st.n++; if (right) st.ok++; st.last = right; st.at = Date.now();
    studyTick(id); X.save(); render(); box.querySelector(`[data-qi="${qs.findIndex((_, j) => qres[j] == null)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const bindQuiz = () => {
    box.querySelectorAll(".card.quiz").forEach((el) => linkLaws(el, lectureLaw(lec)));
    oldLawMark(box.querySelectorAll(".card.quiz"));
    dress(box.querySelectorAll(".card.quiz [lang=ja]"), jaOpt);
    box.querySelectorAll("[data-ox]").forEach((b) => (b.onclick = () => answerQ(+b.closest("[data-qi]").dataset.qi, b.dataset.ox === "1")));
    box.querySelector("[data-finish]")?.addEventListener("click", () => { lectureFinish(id); render(true); });
    box.querySelector("[data-addcards]")?.addEventListener("click", () => {
      let n = 0; S.cards ||= {};
      cards.forEach((_, i) => { const k = `${id}#${i}`; if (!S.cards[k]) { S.cards[k] = { reps: 0, ivl: 0, due: addDays(2 + Math.floor(n / 5)) }; n++; } });
      X.save(); X.toast(`加了 ${n} 张，从后天开始每天约 5 张`); render();
    });
  };
  const cards = data?.cards || [];
  const finishedHtml = () => `<div class="st st-end"><b>这一讲 4 步都完成了 ✓</b>
    <div>已经加入「复听清单」：明天先听规范句（慢 → 常速），再按 1× 听老师原声，不用加速。答错的提问、日语输出、○× 和没记住的术语会出现在明天的复习里。</div>
    ${(() => { const n = cards.filter((_, i) => !S.cards?.[`${id}#${i}`]).length; return n ? `<div class="st-btns"><button data-addcards>把这一讲的 ${n} 张论证卡也加进复习</button><span class="muted small">以后写论述题要默写的；每天最多 15 条，排不下会顺延</span></div>` : cards.length ? `<div class="muted small">这一讲的论证卡已在复习里 ✓</div>` : ""; })()}
    <div class="st-btns"><a class="act" href="#/go">继续今天 →</a><a class="link" href="#/">回到今天的控制台</a></div></div>`;

  // ---------- 画面 ----------
  let genTimer = 0; // 要在第一次 render 之前声明（render 里会调 genWatch）
  const render = (scroll) => {
    let body = "";
    if (R.stage === "say") body = !doc ? noScript() : feed(s1, "pos", `<div class="st st-end"><b>① 中文懂法 完成。</b><div>接下来先过一遍术语，再由慢到快听规范句，把刚懂的内容和日语对上。</div>
      <div class="st-btns"><button class="act" data-stage-next="read">进入 ② 听读日语 →</button></div></div>`);
    else if (R.stage === "read") body = readHtml();
    else if (R.stage === "out") body = (light && !R.finished ? `<div class="pl-light"><span>本讲为过渡 / 非重点讲次</span><button class="act" data-light-skip>略过输出，直接进下一讲 →</button>
        <span class="muted small">时间紧就跳过 ③④，这一讲照样算学完；写了的话也只有没写好的才进明天的复习</span></div>` : "") + (!doc ? noScript() : feed(s3, "opos", `<div class="st st-end"><b>③ 日语输出 完成。</b><div>${light ? "没写好的进了明天的复习（本讲是非重点讲，写对的不再塞进背诵池）。" : "所有日语输出都进了复习（写对的 3 天后，没写好的明天）。"}</div>
      <div class="st-btns"><button class="act" data-stage-next="quiz">进入 ④ ○× 收尾 →</button></div></div>`));
    else body = R.finished && !Object.keys(qres).length ? finishedHtml() + `<details class="pl-again"><summary>再做一遍 ○×</summary>${quizHtml()}</details>` : quizHtml() + (R.finished ? finishedHtml() : "");
    box.innerHTML = tabs() + `<div class="pl-body pl-${R.stage}">${body}</div>` + (R.stage === "say" && doc ? askBoxHtml(id, R) : "");
    box.querySelectorAll("[data-stage]").forEach((b) => (b.onclick = () => setStage(b.dataset.stage)));
    box.querySelectorAll("[data-stage-next]").forEach((b) => (b.onclick = () => { R.st[R.stage] = true; setStage(b.dataset.stageNext, true); }));
    box.querySelector("[data-skip-stage]")?.addEventListener("click", () => { R.st[R.stage] = true; setStage(R.stage === "say" ? "read" : "quiz", true); });
    const gb = box.querySelector("[data-genbox]");
    if (gb && ENV.api != null) { gb.querySelector("[data-gen]")?.addEventListener("click", () => genWatch(gb, true)); genWatch(gb, false); }
    box.querySelector("[data-light-skip]")?.addEventListener("click", () => { R.st.out = true; lectureFinish(id); location.hash = "#/go"; });
    if (R.stage === "say" && doc) { if (R.pos >= s1.length && !R.st.say) { R.st.say = true; X.save(); } bindFeed(s1, "pos"); bindAsk(id, R, render); }
    if (R.stage === "out" && doc) { if (R.opos >= s3.length && !R.st.out) { R.st.out = true; X.save(); } bindFeed(s3, "opos"); }
    if (R.stage === "read") bindRead();
    if (R.stage === "quiz") bindQuiz();
    if (scroll) {
      const key = R.stage === "out" ? "opos" : "pos", list = R.stage === "out" ? s3 : s1;
      const el = (R.stage === "say" || R.stage === "out") && (box.querySelector(`#st-${Math.min(R[key], list.length - 1)}`) || box.querySelector(".st-end"));
      (el || box).scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  render(R.pos > 0 || R.stage !== "say");
  if (auto0) setTimeout(() => runAuto(), 400);
  bindPip(box);
  // 笔记里的 [m:ss] 时间点 → 小窗口播放
  box.addEventListener("click", (e) => { const b = e.target.closest(".tlink[data-t]"); if (b) { e.preventDefault(); e.stopPropagation(); pipOpen(id, +b.dataset.t); } });
  const onKey = (e) => {
    if (!location.hash.startsWith(`#/l/${id}`)) return document.removeEventListener("keydown", onKey);
    if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey) return;
    if (R.stage === "quiz") {
      const i = qs.findIndex((_, j) => qres[j] == null);
      if (i >= 0 && /^[oO]$/.test(e.key)) { e.preventDefault(); answerQ(i, true); }
      if (i >= 0 && /^[xX]$/.test(e.key)) { e.preventDefault(); answerQ(i, false); }
      return;
    }
    if (R.stage !== "say" && R.stage !== "out") return;
    const key = R.stage === "out" ? "opos" : "pos", list = R.stage === "out" ? s3 : s1;
    if ((e.key === " " || e.key === "Enter") && box.querySelector("[data-next]")) { e.preventDefault(); box.querySelector("[data-next]").click(); }
    else if (e.key === "ArrowLeft" && R[key] > 0) { e.preventDefault(); box.querySelector("[data-prev]")?.click(); }
    else if (e.key === "ArrowRight" && R[key] < list.length) { e.preventDefault(); box.querySelector("[data-fwd]")?.click(); }
  };
  document.addEventListener("keydown", onKey);
  // 缺脚本：一键生成 + 显示进度，生成完重新打开本讲（从 ① 中文懂法开始）
  async function genWatch(gb, start) {
    clearTimeout(genTimer);
    const j = start ? await studyGen(id) : await studyJobs();
    if (!gb.isConnected || !location.hash.startsWith(`#/l/${id}`)) return;
    const g = genState(j, id);
    if (!g) return;
    if (g.s === "done" || (start && j?.status === "ready")) {
      await X.reloadInv();
      if (!ENV.local) { gb.innerHTML = `<span class="tc-ok">✓ 已生成</span><span class="muted small">线上版要等内容推送到仓库后才看得到；在这台电脑上打开 http://localhost:4180 现在就能学。</span>`; return; }
      R.stage = "say"; R.pos = 0; X.save(); return viewStudy(id);
    }
    if (g.s === "running" || g.s === "queued") {
      const min = g.s === "running" ? Math.floor((Date.now() - g.started) / 60e3) : 0;
      gb.innerHTML = `<div class="gen-run">${g.s === "running" ? `<span><i class="gen-dot"></i> 后台生成中 · 已 ${min} 分钟</span><small>Opus 生成 → Gemini 逐条核对 → 修正，约 5–10 分钟；可以先去做别的，回来会自动打开</small>`
        : `<span><i class="gen-dot"></i> 排队中，前面还有 ${g.ahead} 讲</span><small>后台一次只生成 1 讲，轮到这一讲会自动开始</small>`}</div>`;
      genTimer = setTimeout(() => genWatch(gb, false), 10e3);
      return;
    }
    if (g.s === "error") {
      gb.innerHTML = `<div class="gen-err">上次生成没成功：${X.esc(g.error || "")}</div><button class="gen-go" data-gen>⚡ 再试一次</button>`;
      gb.querySelector("[data-gen]").onclick = () => genWatch(gb, true);
    }
  }
  X.onLeave(() => { X.save(); clearTimeout(genTimer); document.removeEventListener("keydown", onKey); stopAll(); pipClose(); });
}

// ---------- 问老师（只从讲义回答，带出处） ----------
function askBoxHtml(id, R) {
  const { esc, mdHtml } = X;
  const qa = R.qa || [];
  return `<div class="sa-ask"><div class="sa-ask-h">问老师 <span class="muted small">只从老师的讲义里找答案，每句标出处；讲义没讲的会直说</span></div>
    ${qa.map((m, n) => `<div class="qa"><div class="qa-q">${esc(m.q)}</div>${m.a ? `<div class="qa-a md">${mdHtml(m.a.replace(/〔(\d+)〕/g, (x, k) => `<sup class="cite" data-c="${n}:${k}">${k}</sup>`))}</div>
      ${m.cites?.length ? `<details class="st-src"><summary>出处（${m.cites.length}）</summary>${quotesHtml(id, m.cites.map((c, k) => ({ ...c, ja: `〔${k + 1}〕${c.ja}` })))}</details>` : ""}` : m.err ? `<div class="err">出错：${esc(m.err)}</div>` : `<div class="muted small">老师讲义里找答案中…</div>`}</div>`).join("")}
    ${ENV.api != null ? `<div class="ask-box"><textarea id="saQ" placeholder="哪里不懂就问。Enter 发送，Shift+Enter 换行"></textarea><div class="row"><button class="act" id="saGo" style="margin-left:auto">问</button></div></div>`
      : `<div class="muted small">问老师要在电脑上开着本地服务才能用。</div>`}</div>`;
}
function bindAsk(id, R, render) {
  const ta = X.$("#saQ"); if (!ta) return;
  const go = async () => {
    const q = ta.value.trim(); if (!q) return;
    R.qa ||= [];
    const m = { q, at: Date.now() }; R.qa.push(m); X.save(); render();
    try {
      const history = R.qa.filter((x) => x !== m && x.a).slice(-3).map((x) => ({ q: x.q, a: x.a }));
      const r = await fetch(apiUrl("/api/study-ask"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lecture: id, q, history }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.a) throw new Error(d.error || r.status);
      Object.assign(m, { a: d.a, cites: d.cites });
    } catch (e) { m.err = String(e.message || e); }
    X.save(); if (location.hash.startsWith(`#/l/${id}`)) { render(); X.$(".sa-ask .qa:last-of-type")?.scrollIntoView({ block: "nearest" }); }
  };
  X.$("#saGo").onclick = go;
  ta.onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } };
}

// ---------- 顶栏「传统 / AI」一键切换 ----------
export function renderModeBtn() {
  const b = X.$("#modeBtn"); if (!b) return;
  const ai = isAI();
  b.classList.toggle("on", ai);
  b.innerHTML = `<span class="${ai ? "" : "cur"}">传统</span><span class="${ai ? "cur" : ""}">AI</span>`;
  b.title = ai ? "现在是 AI 学习模式（对话式听课、日语输出、次日复习）。点一下切回传统模式" : "现在是传统学习模式（视频・笔记・卡片）。点一下切到 AI 学习模式";
  document.documentElement.classList.toggle("mode-ai", ai);
}
export function bindModeBtn() {
  X.$("#modeBtn").onclick = () => { X.pref.set("mode", isAI() ? "trad" : "ai"); renderModeBtn(); X.toast(isAI() ? "已切换到 AI 学习模式" : "已切换到传统学习模式"); X.route(); };
  renderModeBtn();
}
