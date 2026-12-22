// 未修・主线：第 0 步「看清目标」(#/m/start) + 读写阶梯 (#/m/train)。2026-12-21 改订（docs/未修模块改造方案.md「〇、学习顺序」）。
// 学习者会日语、没有学术读写训练 → 从考试倒推、由小到大。材料全部是各校公开的未修小论文真题课题文（不再用《法哲学》，那本留给「教养」）：
//   L0 一文ずつ（一段话一句一句读懂：假名・点词・中文对照・拆解，2026-12-22 加的起点）→ L1 段落の芯（课题文一段：找主张句 + 60 字要旨）→ L2 数段の要約（连续几段 150/200 字）→ L3 全文要約（按真题的要約设问字数）
//   → L4 読解設問（真题里「说明筆者の考え」类设问，按原题字数）→ L5 本番（真题全套含见解，限时，在真题工坊）
// 每篇真题第一次用到时，服务器整理一次段落・句子・设问（/api/mishu/train-src/<eid>，AI 只给行号）；批改 /api/mishu/train-check 只对照课题文（L3/L4 加学校公表的出题趣旨）。
// 过关标准（同一级 3 次 ✓ 升级，可手动跳级）是本站的练习设计，不是学校标准。
// 记录：mflow["m:train"] = {level, pass:{1:n,…}}；mflow["m:start"] = {date}；每次作答 messay["m:t:<L>:<eid>[#段/范围/设问]"] = {text, claim, verdict, fb, at}
import { speak, stopSpeak } from "./speak.js?v=91266aca0f";
import { dress, jaText, furiBar, sentX, sxHtml } from "./jatext.js?v=91266aca0f";

let X, H;
export function initMishuTrain(ctx, h) { X = ctx; H = h; }
export const LEVELS = [
  [0, "一文ずつ", "真题课题文的一段，一句一句读懂：先自己说出意思，再对照中文和句子拆解，最后点出主张句"],
  [1, "段落の芯", "真题课题文的一段：点出主张句 + 60 字以内一句要旨"],
  [2, "数段の要約", "课题文连续几段（约 600–1,600 字）：150 / 200 字以内要約"],
  [3, "全文要約", "整篇课题文：按真题的要約设问字数（没有就 400 / 600 字）"],
  [4, "読解設問", "真题里「说明筆者的观点・理由」的设问，按原题字数作答，对照出题趣旨批改"],
  [5, "本番", "真题全套（含自己的见解）限时作答（日大 90 分）+ 双 AI 6 维批改"],
];
const PASS = 3;
export const levelOf = (L) => LEVELS.find((x) => x[0] === +L);
const T = () => (H.coll("mflow")["m:train"] ||= { level: 0, pass: {} });
// 句型（要旨・要約的通用写法，不是答案；内容要自己从课题文里取）
const FRAMES = [["筆者は、〜と主張している。", "作者主张……"], ["〜とは、〜である。", "所谓……就是……"], ["〜ではなく、〜である。", "不是……而是……"], ["〜だからこそ、〜べきである。", "正因为……，所以应当……"], ["〜一方で、〜。", "一方面……，另一方面……"], ["その理由は、〜からである。", "理由是……"]];
const framesHtml = () => `<details class="m-frames"><summary class="small">不知道怎么开头？看常用句型</summary><ul>${FRAMES.map(([j, z]) => `<li><span lang="ja">${j}</span> <span class="muted small">${z}</span></li>`).join("")}</ul></details>`;
const tries = () => H.coll("messay");
const tkey = (L, eid, sub) => `m:t:${L}:${eid}${sub != null ? `#${sub}` : ""}`;
const cnt = (s) => [...String(s || "").replace(/\s/g, "")].length;
export const started = () => !!H.coll("mflow")["m:start"]?.date;
export const trainLevel = () => T().level ?? 0;
const passOf = (L) => {
  if (L >= 5) { const B = H.lastBoot?.(); return (B?.essays || []).filter((e) => !e.masked && (H.coll("messay")[`m:e:${e.id}`]?.stage || 0) >= 4).length; }
  return T().pass?.[L] || 0;
};
export function trainNext() {
  if (!started()) return { href: "#/m/start", label: "第 0 步：先看清目标" };
  const L = trainLevel(), [, name] = levelOf(L);
  return { href: L <= 4 ? `#/m/train/${L}?go=1` : "#/m/train/" + L, label: `L${L} ${name}` };
}
// 真题顺序：日大优先 → 其余学校按年份新→旧；课题文没公开的不用
const PIN = "mTrainPin";
async function openEssays() {
  const B = await H.boot();
  const rank = (e) => (e.school === "nichidai" ? 0 : e.school === "tsukuba" ? 1 : 2);
  return B.essays.filter((e) => !e.masked).sort((a, b) => rank(a) - rank(b) || b.year - a.year || a.id.localeCompare(b.id));
}
const srcMemo = new Map();
// cores：L0・L1 要知道哪些段落写明了主张（过渡段、只举例的段不用）
async function src(eid, cores) {
  const k = eid + (cores ? "+" : "");
  if (!srcMemo.has(k)) srcMemo.set(k, H.api(`/api/mishu/train-src/${eid}${cores ? "?cores=1" : ""}`).catch((e) => { srcMemo.delete(k); throw e; }));
  return srcMemo.get(k);
}
// 某篇真题在某一级能出的题（按原文顺序）
function unitsOf(L, S) {
  if (S.unusable) return [];
  const P = S.paras, sents = S.sents;
  if (L <= 1) {
    const max = L === 0 ? 7 : 12;
    return P.map((p, i) => ({ p, i })).filter(({ p, i }) => p.s[1] - p.s[0] + 1 >= 3 && p.s[1] - p.s[0] + 1 <= max && p.chars >= 80 && (!S.cores || S.cores[i]?.length))
      .map(({ p, i }) => ({ sub: i, a: p.s[0], b: p.s[1], limit: 60, core: S.cores?.[i] || [] }));
  }
  if (L === 2) {
    const out = []; let cur = null;
    P.forEach((p) => {
      if (p.chars < 30) return; // 小标题
      if (!cur) cur = { a: p.s[0], b: p.s[1], chars: 0 };
      cur.b = p.s[1]; cur.chars += p.chars;
      if (cur.chars >= 600) { out.push(cur); cur = null; }
      else if (cur.chars > 1600) { out.push(cur); cur = null; }
    });
    return out.filter((c) => c.chars <= 2200).map((c) => ({ sub: `${c.a}-${c.b}`, a: c.a, b: c.b, limit: c.chars <= 1000 ? 150 : 200 }));
  }
  if (L === 3) {
    if (S.chars > 9000) return [];
    const ask = S.asks.find((x) => x.type === "summary");
    return [{ sub: null, a: 0, b: sents.length - 1, limit: ask?.limit || (S.chars <= 4000 ? 400 : 600), ask, own: !!ask?.limit }];
  }
  if (L === 4) return S.asks.filter((x) => x.type === "explain").map((ask) => ({ sub: ask.label, a: 0, b: sents.length - 1, limit: ask.limit || 600, ask, own: !!ask.limit }));
  return [];
}
// 返回 {e,S,…}；找不到时返回 {none, why}：why = done（都练过）/ nofit（这一级没有合适的材料）/ error（整理失败、本地服务没连上）
async function pickMaterial(L, skip, onWait) {
  const list = await openEssays(), pin = X.pref.get(PIN, "");
  const order = pin ? [...list.filter((e) => e.id === pin), ...list.filter((e) => e.id !== pin)] : list;
  let skipped = 0, done = 0, fit = 0, pinWhy = "";
  for (const e of order) {
    let S;
    const cores = L <= 1;
    if (!srcMemo.has(e.id + (cores ? "+" : ""))) onWait?.(e);
    try { S = await src(e.id, cores); } catch (err) { return { none: true, why: "error", e, msg: err.message }; } // 不要把失败当成「练完了」
    const U = unitsOf(L, S);
    if (e.id === pin && !U.length) pinWhy = S.unusable ? "unusable" : "nofit";
    for (const u of U) {
      fit++;
      if (tries()[tkey(L, e.id, u.sub)]) { done++; continue; }
      if (skipped++ < skip) continue;
      return { e, S, ...u, pinWhy };
    }
  }
  return { none: true, why: fit && done === fit ? "done" : "nofit", pinWhy };
}

// ---------- 第 0 步：看清目标 ----------
export async function viewStart() {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>第 0 步：先看清目标</h1><span class="muted small">先知道最后要写什么，再从小练起</span></div><div class="study-ai" id="ms0"><div class="muted">载入中…</div></div>`;
  const box = X.$("#ms0");
  let SC, B; try { [SC, B] = await Promise.all([H.schools(), H.boot()]); } catch { box.innerHTML = H.needLocal(); return; }
  const sch = (id) => SC.schools.find((s) => s.id === id) || {};
  const nd = sch("nichidai"), tk = sch("tsukuba");
  const field = (s, k, n) => s[k] ? `<div class="m-sfull"><h4>${n}</h4><div lang="ja">${esc(s[k]).replace(/\n/g, "<br>")}</div></div>` : "";
  const EID = "nih2026r1";
  const [E, G] = await Promise.all([H.api(`/api/mishu/essay/${EID}`).catch(() => null), H.api(`/api/mishu/eguide/${EID}`).catch(() => null)]);
  box.innerHTML = `
    <div class="st"><b>① 两所学校实际考什么</b><div class="muted small">以下是 schools.json 记载的原文（${esc(SC.source || "")}，${esc(SC.updated || "")} 整理）；具体以当年募集要项为准。</div>
      <details open class="card"><summary><b>${esc(nd.name)}</b>（双保险校）</summary>${field(nd, "weights", "配点")}${field(nd, "written", "笔试")}${field(nd, "interview", "面接")}</details>
      <details class="card"><summary><b>${esc(tk.name)}</b>（主攻校）</summary>${field(tk, "weights", "配点")}${field(tk, "written", "笔试")}${field(tk, "interview", "口述")}</details></div>
    <div class="st"><b>② 一道真题长什么样：${esc(E?.title || "日本大学 令和8年度 第1期 未修者小論文")}</b>
      ${G ? `<div class="muted small">按句溯源的解剖（${esc(G.verified?.by || "")} 复核${G.verified?.ng ? ` · ⚠ ${G.verified.ng} 项未通过` : " · 全部通过"}）。先只看「要你做什么」。</div>
        <div>${X.mdHtml(G.intro?.zh || "")}</div>
        ${(G.asks || []).map((a) => `<div class="m-ask-h"><b>${esc(a.label)}</b><span class="tag">${esc(a.verb)}</span>${a.limit ? `<span class="tag">${a.limit} 字以内</span>` : ""}${a.points ? `<span class="tag">${a.points} 点</span>` : ""}</div><div class="small">${X.mdHtml(a.zh)}</div>`).join("")}
        ${G.focus?.length ? `<div class="small"><b>采点者看什么（出题趣旨）</b><ul>${G.focus.map((f) => `<li>${esc(f.zh)}</li>`).join("")}</ul></div>` : ""}`
        : `<div class="muted small">这道题的解剖伴读还没生成，可以先看学校公开的问题和出题趣旨。</div>`}
      <div class="st-btns"><a class="link" href="#/m/essay/${EID}">打开这道真题（课题文・出题趣旨全文）→</a></div></div>
    <div class="st"><b>③ 所以从小练起</b><div class="small">两校共同要的是：<b>读懂日语长篇论说文 → 按字数要約 → 用である体写自己的见解</b>。日大没有逻辑选择题；筑波令和 9 起有 1 题逻辑・分析题，但还没有官方样题。所以主线是下面这条读写阶梯，每一级都用<b>各校公开的未修小论文真题</b>（日大优先，其余学校按年份）：</div>
      <ol class="m-ladder-mini">${LEVELS.map(([L, n, d]) => `<li><b>L${L} ${n}</b> <span class="muted small">${d}</span></li>`).join("")}</ol>
      <div class="muted small">升级标准（同一级 ${PASS} 次 ✓）是本站的练习设计，不是学校的标准；觉得太简单可以直接跳级。</div></div>
    <div class="st-btns"><button class="act big" data-go>看完了，从 L${trainLevel()} 开始 →</button></div>`;
  box.querySelector("[data-go]").onclick = () => { H.coll("mflow")["m:start"] = { date: X.today() }; H.tick(); location.hash = `#/m/train/${trainLevel()}?go=1`; };
}

// ---------- 阶梯总览 ----------
export async function viewTrain(level) {
  if (level) return viewLevel(+String(level).split("?")[0], /[?&]go=1/.test(location.hash));
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>读写阶梯</h1><span class="muted small">主线：由小到大，材料全部是各校公开的未修小论文真题</span></div><div id="mtr"></div>`;
  try { await H.boot(); } catch { X.$("#mtr").innerHTML = H.needLocal(); return; }
  const cur = trainLevel();
  X.$("#mtr").innerHTML = `${started() ? "" : `<div class="st"><b>还没做第 0 步。</b> <a class="act" href="#/m/start">先看清目标 →</a></div>`}
    <div class="m-howto">怎么升级：每一级都从真题里取材料；你交一次，AI 判成「✓ 合格」（且没超字数）就记 1 次。<b>同一级拿到 ${PASS} 次 ✓，自动升到下一级</b>。右边的「拿到 ✓ 0/${PASS} 次」就是这一级的进度，和年级、学校无关。</div>
    <div class="m-ladder">${LEVELS.map(([L, n, d]) => {
      const p = passOf(L), st = L < cur ? (p >= PASS ? "done" : "skip") : L === cur ? "cur" : "lock";
      return `<div class="m-rung ${st}"><div><b>L${L} ${n}</b>${st === "cur" ? ' <span class="tag on">当前</span>' : st === "done" ? ' <span class="tc-ok">✓</span>' : st === "skip" ? ' <span class="muted small">跳过了，随时可以回来练</span>' : ""}<div class="muted small">${d}</div></div>
        <div class="m-rung-r"><span class="small">${L <= 4 ? `拿到 ✓ ${p}/${PASS} 次` : `完成 ${p} 篇`}</span><a class="act" href="#/m/train/${L}${st === "lock" ? "?jump=1" : ""}">${st === "lock" ? "跳到这一级" : "练这一级"}</a></div></div>`;
    }).join("")}</div>
    <div class="muted small">「3 次 ✓」是本站的练习设计，不是学校标准；觉得太简单可以点「跳到这一级」直接跳级。</div>`;
}

// ---------- 某一级 ----------
async function viewLevel(L, fromGo) {
  const { app, esc } = X;
  const [, name, desc] = levelOf(L) || [];
  if (!name) { location.hash = "#/m/train"; return; }
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/m/train">← 读写阶梯</a><h1>L${L} ${name}</h1><span class="muted small">${desc}</span></div><div class="study-ai" id="mtl"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mtl");
  X.onLeave(() => stopSpeak());
  if (/[?&]jump=1/.test(location.hash) && L > trainLevel()) { T().level = L; X.save(); X.toast(`已跳到 L${L}`); } // 只有点「跳到这一级」才改级别；回低级练习不降级
  if (L >= 5) return viewEssayLevel(box, L, fromGo);
  let skip = 0, M;
  const load = async () => {
    box.innerHTML = `<div class="muted">找材料中…</div>`;
    try { M = await pickMaterial(L, skip, (e) => { box.innerHTML = `<div class="muted">第一次用「${esc(e.title)}」，正在整理课题文的段落和设问（约 20–40 秒，只做一次）…</div>`; }); } catch { box.innerHTML = H.needLocal(); return; }
    if (M.none) {
      const msg = M.why === "error" ? `整理「${esc(M.e.title)}」时出错（${esc(M.msg || "")}）。多半是本地服务刚好没连上或 AI 一时没回，<a class="link" href="javascript:location.reload()">点这里重试</a>。`
        : M.why === "done" ? (skip ? "后面没有别的段落了。" : "这一级能用的真题段落你都练过了。可以去下一级，或在「真题」里做全套。")
        : "这一级暂时找不到合适的材料。";
      box.innerHTML = `<div class="empty">${msg}</div>${pinBar()}`; bindPin(); return;
    }
    if (M.pinWhy) X.toast(M.pinWhy === "unusable" ? "你固定的那篇不是长篇课题文（比如逻辑推理型的记述题），读写阶梯用不了，先换成别的题" : `你固定的那篇在 L${L} 没有合适的部分，先换成别的题`);
    L === 0 ? drawOne() : draw();
  };
  // L0：一段话一句一句读懂。自己先说意思 → 对照中文和拆解 → 自己判断看懂没有；最后点出主张句（和整理材料时标的主张句对照）
  const drawOne = () => {
    const S = M.S.sents.slice(M.a, M.b + 1), list = S.map((x) => x.t), title = M.e.title, k = tkey(0, M.e.id, M.sub), res = {};
    let at = 0;
    const get = (i) => (i < S.length ? sentX(title, list, i) : null);
    box.innerHTML = `<div class="st"><div class="muted small"><a class="link" href="#/m/essay/${M.e.id}">${esc(title)}</a>${M.S.ocr ? " · OCR（可能有错字）" : ""} · 这一段 ${S.length} 句 · 本级完成 ${passOf(0)}/${PASS} 段（满 ${PASS} 段升到 L1）</div>
      <div class="st-btns">${furiBar()}<span class="sp"></span><button class="mini" data-skip>换一段</button></div>
      <div class="m-src" lang="ja"><p>${S.map((x, n) => `<span class="m-s" data-n="${n}">${esc(x.t)}</span>`).join("")}</p></div>${pinBar()}</div>
      <div id="m0"></div>`;
    dress(box.querySelectorAll(".m-src p"), { title, book: H.wordBook });
    box.querySelector("[data-skip]").onclick = () => { skip++; load(); };
    bindPin();
    const Q = X.$("#m0"), spans = [...box.querySelectorAll(".m-src .m-s")];
    const one = () => {
      spans.forEach((x, n) => { x.classList.toggle("on", n === at); x.classList.toggle("dim", n > at); });
      if (at >= S.length) return last();
      const wait = get(at); wait.catch(() => {});
      Q.innerHTML = `<div class="st"><div class="small"><b>第 ${at + 1} / ${S.length} 句</b> <span class="muted">先自己说出这句的意思（用中文写也行，不提交）。不认识的词直接点上面原文</span></div>
        <div class="m-one" lang="ja">${esc(list[at])}</div>
        <div class="st-btns"><button data-v="0.7">▶ 慢</button><button data-v="1">▶ 常速</button></div>
        <textarea class="st-in" rows="2" placeholder="这句的意思…"></textarea>
        <div class="st-btns"><button class="act" data-show>对照中文和拆解</button></div><div class="slot"></div></div>`;
      dress(Q.querySelectorAll(".m-one"), { title, book: H.wordBook });
      Q.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => speak(list[at], { rate: +b.dataset.v })));
      Q.querySelector("[data-show]").onclick = async (e) => {
        const slot = Q.querySelector(".slot"), n = at; e.target.disabled = true;
        slot.innerHTML = `<div class="muted small">AI 拆解中（第一次约 20–40 秒，之后秒开）…</div>`;
        try { const r = await wait; if (n !== at) return; slot.innerHTML = `${sxHtml(r)}<div class="st-btns"><button data-r="1" class="act">我理解对了</button><button data-r="0">没看懂 / 理解错了</button></div>`; }
        catch (err) { slot.innerHTML = `<div class="muted small">没拆出来：${esc(err.message)}</div><div class="st-btns"><button data-r="0">先跳过这句</button></div>`; }
        get(at + 1)?.catch(() => {}); // 先准备下一句
        slot.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { stopSpeak(); res[at] = +b.dataset.r; H.tick(); at++; one(); }));
      };
    };
    const last = () => {
      spans.forEach((x) => x.classList.remove("on", "dim"));
      Q.innerHTML = `<div class="st"><b>最后：这一段里，作者最想说的是哪一句？</b><div class="st-btns m-pickrow">${S.map((x, n) => `<button data-c="${n}">第 ${n + 1} 句</button>`).join("")}</div><div class="slot"></div></div>`;
      Q.querySelectorAll("[data-c]").forEach((b) => {
        const n = +b.dataset.c;
        b.onmouseenter = () => spans.forEach((x, m) => x.classList.toggle("hl", m === n));
        b.onclick = () => {
          const ok = M.core.includes(S[n].i), bad = Object.values(res).filter((v) => !v).length;
          Q.querySelectorAll("[data-c]").forEach((x) => (x.disabled = true));
          spans.forEach((x, m) => { x.classList.toggle("best", M.core.includes(S[m].i)); x.classList.toggle("pick", m === n); x.classList.remove("hl"); });
          tries()[k] = { claim: S[n].i, verdict: ok ? "good" : "part", bad, at: Date.now() };
          const t = T(); t.pass ||= {}; t.pass[0] = (t.pass[0] || 0) + 1; // 这一级的目标是读懂：做完一段就算 1 次，主张句选错也不扣
          H.tick("train", 1);
          let up = "";
          if (t.pass[0] >= PASS && t.level === 0) { t.level = 1; up = `<div class="m-up">🎉 读懂了 ${PASS} 段，升到 L1「${levelOf(1)[1]}」</div>`; }
          X.save();
          Q.querySelector(".slot").innerHTML = `<div class="why">${ok ? "✓ 对，" : "△ 不是这句。"}主张句是第 ${M.core.map((i) => i - M.a + 1).join("・")} 句（原文里画线的）。${bad ? `<div class="small">有 ${bad} 句没看懂：把那几句「慢 → 常速」再各听一遍，生词点进复习。</div>` : ""}</div>${up}
            <div class="st-btns">${fromGo ? `<a class="act" href="#/m/go">继续今天 →</a>` : ""}<button data-next>${up ? "去 L1 →" : "再来一段"}</button></div>`;
          Q.querySelector("[data-next]").onclick = () => up ? (location.hash = "#/m/train/1") : (skip = 0, load());
        };
      });
    };
    one();
  };
  const draw = () => {
    const S = M.S.sents.slice(M.a, M.b + 1), k = tkey(L, M.e.id, M.sub);
    let claim = null;
    const paraHtml = () => { let html = "", p = -1; for (const x of S) { if (x.p !== p) { if (p >= 0) html += "</p>"; html += "<p>"; p = x.p; } html += `<span class="m-s" data-i="${x.i}">${L === 1 ? `<button class="m-pick" data-i="${x.i}" title="选这一句当主张">${x.i - M.a + 1}</button>` : ""}${esc(x.t)}</span>`; } return html + "</p>"; };
    box.innerHTML = `<div class="st"><div class="muted small"><a class="link" href="#/m/essay/${M.e.id}">${esc(M.e.title)}</a>${M.S.ocr ? " · OCR（可能有错字）" : ""} · ${S.length} 句 · ${cnt(S.map((x) => x.t).join(""))} 字 · 本级拿到 ✓ ${passOf(L)}/${PASS} 次（满 ${PASS} 次升下一级）</div>
      ${M.ask ? `<div class="m-ask"><b>原题 ${esc(M.ask.label)}</b> <span lang="ja">${esc(M.ask.text)}</span>${M.own ? "" : `<div class="muted small">原题没写字数，这里按 ${M.limit} 字练（本站设定）。</div>`}</div>` : ""}
      <div class="st-btns"><button data-say="0.75">▶ 慢速听</button><button data-say="1">▶ 常速听</button><button data-stop>■</button>${furiBar()}<span class="sp"></span><button class="mini" data-skip>换一段</button></div>
      <div class="m-src${L >= 3 ? " long" : ""}" lang="ja">${paraHtml()}</div>${pinBar()}</div>
      <div class="st">${L === 1 ? `<div class="small"><b>① 点出这一段的「主张」那一句</b>（点句子前面的数字；点词看读音和意思）<span id="mtClaim" class="muted"></span></div>` : ""}
      <div class="small"><b>${L === 1 ? "② " : ""}用日语写${L === 1 ? "这一段的要旨（1 句）" : L === 4 ? "原题的答案" : "要約"}</b>，${M.limit} 字以内，である体${L <= 2 ? `<span class="muted">（日语写不出来时，先用中文写也可以：会帮你看内容、列出能用的日语词，但要用日语写对才算 ✓）</span>` : ""}</div>${L <= 2 ? framesHtml() : ""}
      <textarea class="st-in" id="mtIn" lang="ja" rows="${L === 1 ? 3 : L === 2 ? 6 : 12}"></textarea>
      <div class="st-btns"><span class="m-cnt" id="mtN"></span><span class="sp"></span><button class="act" data-sub>提交批改</button></div><div class="slot"></div></div>`;
    const ta = X.$("#mtIn"), n = X.$("#mtN");
    const upd = () => { const c = cnt(ta.value); n.textContent = `${c} / ${M.limit} 字`; n.classList.toggle("over", c > M.limit); };
    ta.oninput = upd; upd();
    box.querySelectorAll(".m-src p").forEach((p) => dress([p], { title: M.e.title, book: H.wordBook })); // 一段一组：点词的释义按这一段的语境给
    let saying = 0;
    const sentText = (el) => M.S.sents[+el.dataset.i].t;
    box.querySelectorAll("[data-say]").forEach((b) => (b.onclick = async () => { const my = ++saying; for (const el of box.querySelectorAll(".m-src .m-s")) { if (my !== saying || !el.isConnected) break; el.classList.add("on"); await speak(sentText(el), { rate: +b.dataset.say }); el.classList.remove("on"); } }));
    box.querySelector("[data-stop]").onclick = () => { saying++; stopSpeak(); };
    box.querySelector("[data-skip]").onclick = () => { skip++; load(); };
    bindPin();
    box.querySelectorAll(".m-src .m-s").forEach((el) => (el.onclick = () => {
      if (L !== 1) return speak(sentText(el), { rate: 0.85 });
      claim = +el.dataset.i;
      box.querySelectorAll(".m-src .m-s").forEach((x) => x.classList.toggle("pick", x === el));
      X.$("#mtClaim").textContent = ` 已选第 ${claim - M.a + 1} 句`;
    }));
    box.querySelector("[data-sub]").onclick = async (e) => {
      if (!ta.value.trim()) return;
      if (L === 1 && claim == null) return X.toast("先点出主张那一句");
      e.target.disabled = true; e.target.textContent = "AI 对照原文批改中…";
      try {
        const g = await H.api("/api/mishu/train-check", { level: L, eid: M.e.id, a: M.a, b: M.b, claim, text: ta.value, limit: M.limit, ask: M.ask?.text || "" });
        tries()[k] = { text: ta.value, claim, verdict: g.verdict, fb: g.zh, at: Date.now() };
        const t = T(); t.pass ||= {};
        if (g.verdict === "good" && !g.over) t.pass[L] = (t.pass[L] || 0) + 1;
        (g.rewrites || []).forEach((r, i) => r.quote && r.better && H.addRev("rw", `${k.slice(4)}-${i}`, { quote: r.quote, better: r.better, zh: r.zh || "" }));
        H.tick("train", 1);
        let up = "";
        if (t.pass[L] >= PASS && t.level === L && L < 5) { t.level = L + 1; up = `<div class="m-up">🎉 L${L} 已 ${PASS} 次 ✓，升到 L${L + 1}「${levelOf(L + 1)[1]}」</div>`; }
        X.save();
        box.querySelector(".slot").innerHTML = resultHtml(g, S, L, M.a) + up + `<div class="st-btns">${fromGo ? `<a class="act" href="#/m/go">继续今天 →</a>` : ""}<button data-next>${up ? `去 L${L + 1} →` : "再来一篇"}</button></div>`;
        if (L === 1 && g.claim?.best) box.querySelectorAll(".m-src .m-s").forEach((x) => x.classList.toggle("best", g.claim.best.includes(+x.dataset.i)));
        box.querySelectorAll(".m-cover [data-src]").forEach((el) => (el.onmouseenter = () => box.querySelectorAll(".m-src .m-s").forEach((x) => x.classList.toggle("hl", el.dataset.src.split(",").includes(x.dataset.i)))));
        box.querySelector("[data-next]").onclick = () => up ? (location.hash = `#/m/train/${L + 1}`) : (skip = 0, load());
        e.target.remove();
      } catch (err) { e.target.disabled = false; e.target.textContent = "提交批改"; X.toast(err.message, 3000); }
    };
  };
  // 指定一篇真题（默认：日大优先，其余按年份）
  const pinBar = () => `<div class="m-pin small muted">材料：<select data-pin><option value="">自动（日大优先 → 其余学校按年份）</option></select></div>`;
  const bindPin = async () => {
    const sel = box.querySelector("[data-pin]"); if (!sel) return;
    const list = await openEssays().catch(() => []), cur = X.pref.get(PIN, "");
    sel.insertAdjacentHTML("beforeend", list.map((e) => `<option value="${e.id}" ${e.id === cur ? "selected" : ""}>${esc(e.title)}</option>`).join(""));
    sel.onchange = () => { X.pref.set(PIN, sel.value); skip = 0; load(); };
  };
  load();
}

function resultHtml(g, S, L, a = 0) {
  const { esc } = X;
  const V = { good: ["✓", "要点抓住了"], part: ["△", "抓住一部分"], miss: ["✗", "要点没抓住"] }[g.verdict] || ["?", ""];
  return `<div class="why"><b class="m-v ${g.verdict}">${V[0]} ${V[1]}</b> <span class="small ${g.over ? "tc-warn" : "muted"}">${g.chars} / ${g.limit} 字${g.over ? " · 超字数（不算过关）" : ""}</span>${g.copy ? ' <span class="tag">照抄原文偏多</span>' : ""}
    ${L === 1 && g.claim ? `<div class="small">${g.claim.ok ? "✓" : "✗"} 主张句：第 ${(g.claim.best || []).map((n) => (L === 1 ? n - a + 1 : n)).join("・")} 句 — ${esc(g.claim.zh || "")}</div>` : ""}
    <ul class="m-cover">${(g.cover || []).map((c) => `<li class="${c.ok ? "ok" : "tc-warn"}" data-src="${(c.src || []).join(",")}">${c.ok ? "✓" : "✗"} <span lang="ja">${esc(c.point)}</span> <span class="muted small">（第 ${(c.src || []).map((n) => (L === 1 ? n - a + 1 : n)).join("・")} 句）</span> — ${esc(c.zh)}</li>`).join("")}</ul>
    <p>${esc(g.zh || "")}</p>
    ${g.ref ? `<details><summary class="small">AI 参考例（一例，不是标准答案）</summary><div lang="ja" class="ja-ref">${esc(g.ref)}</div>${g.refNote ? `<div class="muted small">${esc(g.refNote)}</div>` : ""}</details>` : ""}
    ${g.rewrites?.length ? `<div class="small"><b>日语表达（已进复习）</b>${g.rewrites.map((r) => `<div class="m-rw"><span lang="ja" class="del">${esc(r.quote)}</span> → <span lang="ja">${esc(r.better)}</span><div class="muted">${esc(r.zh || "")}</div></div>`).join("")}</div>` : ""}</div>`;
}

async function viewEssayLevel(box, L, fromGo) {
  const { esc } = X;
  const B = await H.boot().catch(() => null);
  if (!B) { box.innerHTML = H.needLocal(); return; }
  const open = await openEssays();
  box.innerHTML = `<div class="st"><div class="small">全真：选一道课题文公开的真题，按考试时间一口气写完全部设问（含自己的见解；日大 90 分）。进真题后按 ① 解剖 → ② 要約 → ③ 骨架・作答（有计时）→ ④ 双 AI 批改。课题文没公开的学校（筑波等）要按出典自己找原书，不放在这里。</div>
    <div class="muted small">完成 ${passOf(L)} 篇（走完 4 阶算 1 篇）</div></div>
    ${open.map((e) => { const st = H.coll("messay")[`m:e:${e.id}`]?.stage || 0; return `<a class="tc-row" href="#/m/essay/${e.id}${fromGo ? "?go=1" : ""}"><span>${esc(e.title)}${e.ocr ? '<span class="muted small"> · OCR</span>' : ""}${B.guides.includes(e.id) ? '<span class="muted small"> · 伴读就绪</span>' : ""}</span><span class="${st >= 4 ? "tc-ok" : ""}">${st >= 4 ? "✓ 完成" : st ? `到第 ${st + 1} 阶` : "未做"}</span></a>`; }).join("")}`;
}
