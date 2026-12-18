// AI 学习模式：按老师讲义推进的对话（脚本 data/study/<id>.json，tools/study-gen.mjs 生成）
// 原则：内容和顺序 = 老师讲义；每一步都能点开老师原话（字幕原文 + 时间点）；AI 只判断回答、回答提问，标准是老师原话。
// 学习记录：S.study[讲id] = {pos, res:{步骤key:"good|partial|miss"}, ans:{key:{a, fb}}, qa:[{q,a,cites}], done}
//           S.srev[讲id#步骤key] = {due, iv, n}  次日复习（答错・不全的提问，和所有日语输出）
import { LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=1cfcb54371";
import { ENV, apiUrl, loadStudy } from "./store.js?v=1cfcb54371";

let X; // app.js 传来的工具：app, $, esc, mdHtml, toast, pref, save, today, state
export function initStudy(ctx) { X = ctx; }

export const isAI = () => X.pref.get("mode", "trad") === "ai";
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const ts = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const RL = { good: ["✓", "答对了"], partial: ["△", "部分对"], miss: ["✗", "没答到"] };

// 脚本 → 平铺的步骤列表（每步带 sk = "段.步"，intro 的 sk = "intro"；st.key 是日语输出的关键词）
function flat(doc) {
  const out = [{ ...doc.intro, k: "intro", sk: "intro" }];
  doc.sections.forEach((sec, s) => sec.steps.forEach((st, i) => out.push({ ...st, sk: `${s}.${i}`, s, i, sec, first: i === 0 })));
  return out;
}
const rec = (id) => { const S = X.state(); S.study ||= {}; return (S.study[id] ||= { pos: 0, res: {}, ans: {}, qa: [] }); };
const srev = () => { const S = X.state(); return (S.srev ||= {}); };
export function dueReviews() { const t = X.today(); return Object.entries(srev()).filter(([, v]) => v.due && v.due <= t).map(([k]) => k); }

// ---------- 讲义原文（每步的引用） ----------
function quotesHtml(id, quotes, cls = "") {
  const { esc } = X;
  return `<div class="sq ${cls}">${(quotes || []).map((q) => `<div class="sq-row"><button class="sq-t" data-pv="${q.id || id}" data-pt="${q.t}" title="在右下角的小窗口里从这里播放">▶ ${q.id && q.id !== id ? `第${LECTURE_BY_ID[q.id]?.n}講 ` : ""}${ts(q.t)}</button><span class="sq-ja">${esc(q.ja)}</span></div>`).join("")}</div>`;
}
// ---------- 画中画视频：页面角落的小窗口，可拖动，滚动时一直在 ----------
let pip = null; // {el, player, vid, lec}
function pipOpen(lecId, t) {
  const lec = LECTURE_BY_ID[lecId]; if (!lec) return;
  if (!pip) {
    const el = document.createElement("div");
    el.className = "pip" + (X.pref.get("pipBig", false) ? " big" : "");
    const pos = X.pref.get("pipPos", null);
    if (pos) Object.assign(el.style, { left: pos.x + "px", top: pos.y + "px", right: "auto", bottom: "auto" });
    el.innerHTML = `<div class="pip-h"><span class="pip-t"></span><button data-pz title="放大 / 缩小">⤢</button><button data-px title="关闭">×</button></div><div class="pip-v"><div id="pipPlayer"></div></div>`;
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
    el.querySelector("[data-pz]").onclick = () => { el.classList.toggle("big"); X.pref.set("pipBig", el.classList.contains("big")); };
  }
  pip.el.querySelector(".pip-t").textContent = `${SUBJECT_BY_ID[lec.subject].title} 第${lec.n}講 · 从 ${ts(t)} 播放`;
  if (pip.player?.loadVideoById) {
    if (pip.vid === lec.video) { pip.player.seekTo(t, true); pip.player.playVideo(); }
    else pip.player.loadVideoById({ videoId: lec.video, startSeconds: t });
  } else {
    X.loadYT().then(() => {
      pip.player = new YT.Player("pipPlayer", { videoId: lec.video, playerVars: { start: Math.floor(t), autoplay: 1, rel: 0, playsinline: 1 },
        events: { onReady: (e) => e.target.playVideo() } });
    });
  }
  pip.vid = lec.video; pip.lec = lecId;
}
function pipClose() { if (!pip) return; try { pip.player?.destroy(); } catch {} pip.el.remove(); pip = null; }
// 学习页、复习页里所有「▶ 时间」都走这里
function bindPip(root) {
  root.addEventListener("click", (e) => { const b = e.target.closest("[data-pv]"); if (b) { e.preventDefault(); pipOpen(b.dataset.pv, +b.dataset.pt); } });
}

const termsHtml = (terms) => terms?.length ? `<div class="st-terms">${terms.map((t) => `<span class="term"><b>${X.esc(t.ja)}</b>${t.yomi ? `<i>${X.esc(t.yomi)}</i>` : ""}<span>${X.esc(t.zh)}</span></span>`).join("")}</div>` : "";
const bzHtml = (bz) => bz && !X.pref.get("hideBz", false) ? `<div class="st-bz"><span class="bz-tag">讲义以外补充 · 未经老师确认</span>${X.mdHtml(bz)}</div>` : "";

// ---------- 一步的 HTML ----------
function stepHtml(id, st, R, active, n) {
  const { esc, mdHtml } = X;
  const head = st.first ? `<div class="st-sec"><span>${esc(st.sec.title)}</span><i>${esc(st.sec.zh || "")}</i></div>` : "";
  const src = `<details class="st-src"><summary>老师原话</summary>${quotesHtml(id, st.quotes)}</details>`;
  if (st.k === "say" || st.k === "intro") {
    return `${head}<div class="st st-say">${st.k === "intro" ? `<div class="st-lab">这一讲的位置</div>` : ""}<div class="md">${mdHtml(st.zh)}</div>${termsHtml(st.terms)}${bzHtml(st.bz)}${src}</div>`;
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
      <div class="st-key">${out ? `<span class="muted small">参考日语（书面体）</span><div lang="ja" class="ja-ref">${esc(st.ja)}</div>${st.key?.length ? `<div class="kw">${st.key.map((k) => `<span lang="ja">${esc(k)}</span>`).join("")}</div>` : ""}` : `<span class="muted small">参考答案</span>${mdHtml(st.a)}`}</div>
      <details class="st-src" ${r !== "good" ? "open" : ""}><summary>老师原话</summary>${quotesHtml(id, st.quotes)}</details>`;
  } else body = n != null ? `<div class="st-btns"><span class="muted small">跳过了</span><button data-goto="${n}">现在回答</button></div>` : "";
  return `${head}<div class="st st-${st.k} ${r ? "answered" : ""}">${lab}<div class="st-q">${mdHtml(st.q)}</div>${body}</div>`;
}

// 答完一步：记结果，答错・不全的进次日复习；日语输出不论对错都进复习（对的 3 天后）
function record(id, st, r, extra) {
  const R = rec(id);
  R.res[st.sk] = r;
  R.ans[st.sk] = { ...(R.ans[st.sk] || {}), ...extra };
  delete R.ans[st.sk].draft;
  const k = `${id}#${st.sk}`;
  if (r !== "good" || st.k === "out") srev()[k] = { due: addDays(r === "good" ? 3 : 1), iv: r === "good" ? 3 : 1, n: 0 };
  X.save();
}

async function check(id, st, answer) {
  const r = await fetch(apiUrl("/api/study-check"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lecture: id, s: st.s, i: st.i, answer }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.r) throw new Error(d.error || r.status);
  return d;
}

// ---------- 学习页 ----------
export async function viewStudy(id) {
  const { app, esc } = X;
  const lec = LECTURE_BY_ID[id], s = SUBJECT_BY_ID[lec.subject];
  const prev = s.lectures[lec.n - 2], next = s.lectures[lec.n];
  app.innerHTML = `<div class="lec-head"><a class="link" href="#/s/${s.id}">← ${s.title}</a><span class="no">第${lec.n}講</span><h1>${esc(lec.title)}</h1>
    ${prev ? `<a class="link" href="#/l/${prev.id}">上一讲</a>` : ""}${next ? `<a class="link" href="#/l/${next.id}">下一讲</a>` : ""}</div>
    <div class="study-ai" id="sa"><div class="empty">读取中…</div></div>`;
  let doc = null;
  try { doc = await loadStudy(id); } catch {}
  const box = X.$("#sa");
  if (!doc) {
    box.innerHTML = `<div class="empty">这一讲还没有 AI 学习版（目前只做了试点讲次）。<br><button class="act" data-trad>切回传统模式看这一讲</button></div>`;
    box.querySelector("[data-trad]").onclick = () => { X.pref.set("mode", "trad"); renderModeBtn(); X.route(); };
    return;
  }
  const steps = flat(doc);
  const R = rec(id);
  R.pos = Math.min(R.pos || 0, steps.length);
  const render = (scroll) => {
    const shown = steps.slice(0, R.pos + 1);
    const curSt = steps[R.pos];
    const done = R.pos >= steps.length;
    if (done && !R.done) { R.done = true; X.save(); }
    const nAsk = steps.filter((x) => x.k === "ask" || x.k === "out").length, nDone = Object.keys(R.res).length;
    box.innerHTML = `
      <div class="sa-bar"><div class="sa-prog"><i style="width:${Math.round((Math.min(R.pos, steps.length) / steps.length) * 100)}%"></i></div>
        <button class="sa-nav" data-prev ${R.pos <= 0 ? "disabled" : ""} title="回到上一步（←）">‹ 上一步</button>
        <button class="sa-nav sa-cur" data-map title="打开步骤目录，点任意一步跳过去">第 ${Math.min(R.pos + 1, steps.length)} / ${steps.length} 步 ▾</button>
        <button class="sa-nav" data-fwd ${done ? "disabled" : ""} title="下一步（→）；提问没答时 = 跳过">${curSt && (curSt.k === "ask" || curSt.k === "out") && R.res[curSt.sk] == null ? "跳过 ›" : "下一步 ›"}</button>
        <span class="muted small">已答 ${nDone}/${nAsk}</span>
        <button class="sa-nav" data-video title="打开老师视频小窗口">▶ 视频</button>
        <label class="small muted sa-opt"><input type="checkbox" id="hideBz" ${X.pref.get("hideBz", false) ? "checked" : ""}> 隐藏讲义以外补充</label>
        <button class="link small" data-restart>从头再来</button>
        ${mapOpen ? mapHtml() : ""}</div>
      <div class="sa-feed">${shown.map((st, n) => `<div class="st-wrap" id="st-${n}">${stepHtml(id, st, R, n === R.pos, n)}</div>`).join("")}
        ${done ? `<div class="st st-end"><b>这一讲学完了。</b><div>答错、没答全的地方和所有日语输出，明天开头会出现在「AI 复习」里（${dueReviews().length} 条今天到期）。</div>
          <div class="st-btns">${next ? `<a class="act" href="#/l/${next.id}">下一讲</a>` : ""}<a class="link" href="#/sreview">AI 复习</a></div></div>` : ""}
        ${!done && curSt && (curSt.k === "say" || curSt.k === "intro") ? `<div class="st-btns st-next"><button class="act" data-next>懂了，继续 →</button><span class="muted small">空格 / Enter</span></div>` : ""}
      </div>
      ${askBoxHtml(id, R)}`;
    bind();
    if (scroll) (box.querySelector(`#st-${Math.min(R.pos, steps.length - 1)}`) || box.querySelector(".st-end"))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // 步骤目录：按段落列出每一步（讲＝讲解，问＝提问，日＝日语输出），点了就跳过去
  let mapOpen = false;
  const mapHtml = () => `<div class="sa-map">${doc.sections.map((sec, si) => `<div class="sm-sec"><div class="sm-h">${X.esc(sec.title)}</div><div class="sm-row">${
    steps.map((st, n) => [st, n]).filter(([st]) => st.s === si || (si === 0 && st.k === "intro")).map(([st, n]) => {
      const r = R.res[st.sk];
      const t = st.k === "ask" ? "问" : st.k === "out" ? "日" : "讲";
      return `<button class="sm-st ${n === R.pos ? "cur" : ""} ${n > R.pos ? "later" : ""} ${r ? "r-" + r : ""}" data-goto="${n}" title="第 ${n + 1} 步：${X.esc((st.zh || st.q || "").slice(0, 40))}">${t}</button>`;
    }).join("")}</div></div>`).join("")}
    <div class="muted small">讲＝讲解　问＝提问　日＝用日语说　·　绿＝答对　黄＝部分对　红＝没答到　·　进度自动保存，下次打开从这里继续</div></div>`;
  const goTo = (n) => { R.pos = Math.max(0, Math.min(steps.length, n)); mapOpen = false; X.save(); render(true); };
  const nextStep = () => goTo(R.pos + 1);
  const bind = () => {
    box.querySelector("#hideBz").onchange = (e) => { X.pref.set("hideBz", e.target.checked); render(); };
    box.querySelector("[data-restart]").onclick = () => { if (confirm("从第一步重新开始？（之前的回答记录会清掉）")) { Object.assign(R, { pos: 0, res: {}, ans: {} }); X.save(); render(); } };
    box.querySelector("[data-next]")?.addEventListener("click", nextStep);
    box.querySelector("[data-prev]").onclick = () => goTo(R.pos - 1);
    box.querySelector("[data-fwd]").onclick = nextStep;
    box.querySelector("[data-map]").onclick = () => { mapOpen = !mapOpen; render(); };
    box.querySelector("[data-video]").onclick = () => { const st = steps[Math.min(R.pos, steps.length - 1)]; pipOpen(id, st.quotes?.[0]?.t || 0); };
    box.querySelectorAll("[data-goto]").forEach((b) => (b.onclick = () => goTo(+b.dataset.goto)));
    const st = steps[R.pos], ta = box.querySelector("#stIn");
    if (ta) {
      ta.oninput = () => { R.ans[st.sk] = { ...(R.ans[st.sk] || {}), draft: ta.value }; };
      const go = async () => {
        const v = ta.value.trim(); if (!v) return ta.focus();
        const b = box.querySelector("[data-check]"); b.disabled = true; b.textContent = "AI 对照老师原话中…";
        try { const d = await check(id, st, v); record(id, st, d.r, { a: v, fb: d.fb, again: d.again, fix: d.fix, lang: d.lang }); R.pos++; render(true); }
        catch (e) { b.disabled = false; b.textContent = "提交"; X.toast("出错了：" + (e.message || e), 3000); }
      };
      box.querySelector("[data-check]")?.addEventListener("click", go);
      ta.onkeydown = (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } };
      box.querySelector("[data-show]").onclick = () => selfGrade(st, ta.value.trim());
      setTimeout(() => ta.focus({ preventScroll: true }), 50);
    }
    bindAsk(id, R, render);
  };
  // 不提交 AI，直接看答案：自己判断懂没懂
  const selfGrade = (st, v) => {
    const el = box.querySelector(`#st-${R.pos} .st-btns`);
    el.outerHTML = `<div class="st-key">${st.k === "out" ? `<span class="muted small">参考日语</span><div lang="ja" class="ja-ref">${X.esc(st.ja)}</div>` : `<span class="muted small">参考答案</span>${X.mdHtml(st.a)}`}${quotesHtml(id, st.quotes)}</div>
      <div class="st-btns"><span class="muted small">对照之后：</span><button data-sg="good">我答对了</button><button data-sg="partial">对了一部分</button><button data-sg="miss">没答到 / 不会</button></div>`;
    box.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => { record(id, st, b.dataset.sg, { a: v, self: true }); R.pos++; render(true); }));
  };
  render(R.pos > 0);
  bindPip(box);
  const onKey = (e) => {
    if (!location.hash.startsWith(`#/l/${id}`)) return document.removeEventListener("keydown", onKey);
    if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
    if ((e.key === " " || e.key === "Enter") && box.querySelector("[data-next]")) { e.preventDefault(); nextStep(); }
    else if (e.key === "ArrowLeft" && R.pos > 0) { e.preventDefault(); goTo(R.pos - 1); }
    else if (e.key === "ArrowRight" && R.pos < steps.length) { e.preventDefault(); nextStep(); }
  };
  document.addEventListener("keydown", onKey);
  X.onLeave(() => { document.removeEventListener("keydown", onKey); pipClose(); });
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

// ---------- AI 复习：到期的提问和日语输出 ----------
export async function viewStudyReview() {
  const { app } = X;
  const keys = dueReviews();
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 科目</a><h1>AI 复习</h1></div>
    <div class="study-ai" id="sa">${keys.length ? `<div class="muted small">今天到期 ${keys.length} 条：昨天答错、没答全的地方，和要用日语说出来的要点。</div>` : `<div class="empty">今天没有要复习的。学完一讲后，答错的和日语输出会在第二天出现在这里。</div>`}</div>`;
  if (!keys.length) return;
  const box = X.$("#sa");
  bindPip(box);
  X.onLeave(pipClose);
  const docs = {};
  let n = 0;
  const show = async () => {
    if (n >= keys.length) { box.innerHTML = `<div class="st st-end"><b>今天的复习做完了。</b></div>`; return; }
    const [id, key] = keys[n].split("#");
    docs[id] ||= await loadStudy(id).catch(() => null);
    const st = docs[id] && flat(docs[id]).find((x) => x.sk === key);
    if (!st) { delete srev()[keys[n]]; X.save(); n++; return show(); }
    const lec = LECTURE_BY_ID[id];
    const R = { res: {}, ans: {} };
    box.innerHTML = `<div class="muted small">${n + 1} / ${keys.length} · ${SUBJECT_BY_ID[lec.subject].title} 第${lec.n}講</div>${stepHtml(id, { ...st, first: false }, R, true)}`;
    const ta = box.querySelector("#stIn");
    const finish = (r, extra) => {
      R.res[st.sk] = r; R.ans[st.sk] = extra;
      const v = srev()[keys[n]];
      if (r === "good") { v.iv = Math.round((v.iv || 1) * 2.5); v.n = (v.n || 0) + 1; } else v.iv = 1;
      v.due = addDays(v.iv); X.save();
      box.innerHTML = `<div class="muted small">${n + 1} / ${keys.length} · ${SUBJECT_BY_ID[lec.subject].title} 第${lec.n}講 · 下次：${v.iv} 天后</div>${stepHtml(id, { ...st, first: false }, R, false)}<div class="st-btns"><button class="act" data-nx>下一条 →</button></div>`;
      box.querySelector("[data-nx]").onclick = () => { n++; show(); };
    };
    box.querySelector("[data-check]")?.addEventListener("click", async (e) => {
      const v = ta.value.trim(); if (!v) return;
      e.target.disabled = true; e.target.textContent = "AI 对照老师原话中…";
      try { const d = await check(id, st, v); finish(d.r, { a: v, fb: d.fb, again: d.again, fix: d.fix, lang: d.lang }); }
      catch (err) { e.target.disabled = false; e.target.textContent = "提交"; X.toast("出错了：" + (err.message || err), 3000); }
    });
    box.querySelector("[data-show]").onclick = () => {
      const el = box.querySelector(".st-btns");
      el.outerHTML = `<div class="st-key">${st.k === "out" ? `<div lang="ja" class="ja-ref">${X.esc(st.ja)}</div>` : X.mdHtml(st.a)}${quotesHtml(id, st.quotes)}</div>
        <div class="st-btns"><button data-sg="good">我答对了</button><button data-sg="partial">对了一部分</button><button data-sg="miss">不会</button></div>`;
      box.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => finish(b.dataset.sg, { a: ta.value.trim(), self: true })));
    };
  };
  show();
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
// 首页（AI 模式）顶部的提示条
export function homeBanner(inv) {
  const due = dueReviews().length;
  const ids = inv.study || [];
  const S = X.state();
  const go = ids.find((id) => !(S.study?.[id]?.done)) || ids[0];
  const lec = go && LECTURE_BY_ID[go];
  return `<div class="ai-banner"><b>AI 学习模式</b>
    ${due ? `<a class="act" href="#/sreview">先复习：今天到期 ${due} 条</a>` : ""}
    ${lec ? `<a class="act" href="#/l/${go}">${S.study?.[go]?.pos ? "继续" : "开始"}：${SUBJECT_BY_ID[lec.subject].title} 第${lec.n}講</a>` : ""}
    <span class="muted small">已有 AI 版的讲次：${ids.length ? ids.map((id) => `${SUBJECT_BY_ID[LECTURE_BY_ID[id].subject].title}第${LECTURE_BY_ID[id].n}講`).join("、") : "还没有"}</span></div>`;
}
