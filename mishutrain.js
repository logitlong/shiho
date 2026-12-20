// 未修・主线：第 0 步「看清目标」(#/m/start) + 读写阶梯 (#/m/train)。2026-12-21 改订（docs/未修模块改造方案.md「〇、学习顺序」）。
// 学习者会日语、没有学术读写训练 → 从考试倒推、由小到大：
//   L1 段落の芯（一段找主张句 + 60 字要旨）→ L2 節の要約（200 字）→ L3 全文要約（400 / 600 字）→ L4 要約＋見解（公开课题文真题）→ L5 本番限时
// L1–L3 材料 = 《法哲学》原著（按句编号），批改 /api/mishu/train-check 只对照原文；L4/L5 走真题工坊（mishuessay.js）。
// 过关标准（同一级 3 次 ✓ 升级，可手动跳级）是本站的练习设计，不是学校标准。
// 记录：mflow["m:train"] = {level, pass:{1:n,…}}；mflow["m:start"] = {date}；每次作答 messay["m:t:<L>:<bid>/<uid>[#p]"] = {text, claim, verdict, fb, at}
import { speak, stopSpeak } from "./speak.js?v=091ff091e1";

let X, H;
export function initMishuTrain(ctx, h) { X = ctx; H = h; }
export const LEVELS = [
  [1, "段落の芯", "一段（3–10 句）：点出主张句 + 60 字以内一句要旨"],
  [2, "節の要約", "一节（约 1,000–2,000 字）：200 字以内要約"],
  [3, "全文要約", "一节长文（约 2,000–4,500 字）：400 / 600 字以内要約（日大形式）"],
  [4, "要約＋見解", "公开课题文的真题：要約 + 自己的见解（真题工坊 ②③④）"],
  [5, "本番", "同类真题限时全真作答（日大 90 分）+ 双 AI 6 维批改"],
];
const PASS = 3;
const T = () => (H.coll("mflow")["m:train"] ||= { level: 1, pass: {} });
const tries = () => H.coll("messay");
const tkey = (L, bid, uid, p) => `m:t:${L}:${bid}/${uid}${p != null ? `#${p}` : ""}`;
const cnt = (s) => [...String(s || "").replace(/\s/g, "")].length;
export const started = () => !!H.coll("mflow")["m:start"]?.date;
export const trainLevel = () => T().level || 1;
const passOf = (L) => {
  if (L >= 4) { const B = H.lastBoot?.(); return (B?.essays || []).filter((e) => !e.masked && (H.coll("messay")[`m:e:${e.id}`]?.stage || 0) >= 4).length; }
  return T().pass?.[L] || 0;
};
export function trainNext() {
  if (!started()) return { href: "#/m/start", label: "第 0 步：先看清目标" };
  const L = trainLevel(), [, name] = LEVELS[L - 1];
  return { href: L <= 3 ? `#/m/train/${L}?go=1` : "#/m/train/" + L, label: `L${L} ${name}` };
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
    <div class="st"><b>③ 所以从小练起</b><div class="small">两校共同要的是：<b>读懂日语长篇论说文 → 按字数要約 → 用である体写自己的见解</b>。日大没有逻辑选择题；筑波令和 9 起有 1 题逻辑・分析题，但还没有官方样题。所以主线是下面这条读写阶梯，每一级都用真实原著或真题：</div>
      <ol class="m-ladder-mini">${LEVELS.map(([L, n, d]) => `<li><b>L${L} ${n}</b> <span class="muted small">${d}</span></li>`).join("")}</ol>
      <div class="muted small">升级标准（同一级 ${PASS} 次 ✓）是本站的练习设计，不是学校的标准；觉得太简单可以直接跳级。</div></div>
    <div class="st-btns"><button class="act big" data-go>看完了，从 L1 开始 →</button></div>`;
  box.querySelector("[data-go]").onclick = () => { H.coll("mflow")["m:start"] = { date: X.today() }; H.tick(); location.hash = "#/m/train/1?go=1"; };
}

// ---------- 阶梯总览 ----------
export async function viewTrain(level) {
  if (level) return viewLevel(+String(level).split("?")[0], /[?&]go=1/.test(location.hash));
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>读写阶梯</h1><span class="muted small">主线：由小到大，材料只用原著和公开真题</span></div><div id="mtr"></div>`;
  try { await H.boot(); } catch { X.$("#mtr").innerHTML = H.needLocal(); return; }
  const cur = trainLevel();
  X.$("#mtr").innerHTML = `${started() ? "" : `<div class="st"><b>还没做第 0 步。</b> <a class="act" href="#/m/start">先看清目标 →</a></div>`}
    <div class="m-ladder">${LEVELS.map(([L, n, d]) => {
      const p = passOf(L), st = L < cur ? "done" : L === cur ? "cur" : "lock";
      return `<div class="m-rung ${st}"><div><b>L${L} ${n}</b>${st === "cur" ? ' <span class="tag on">当前</span>' : st === "done" ? ' <span class="tc-ok">✓</span>' : ""}<div class="muted small">${d}</div></div>
        <div class="m-rung-r"><span class="small">${L <= 3 ? `✓ ${p}/${PASS}` : `完成 ${p} 篇`}</span><a class="act" href="#/m/train/${L}${st === "lock" ? "?jump=1" : ""}">${st === "lock" ? "跳到这一级" : "练这一级"}</a></div></div>`;
    }).join("")}</div>
    <div class="muted small">升级标准是本站的练习设计（同一级 ${PASS} 次 ✓），不是学校标准。点「跳到这一级」会把当前级别设成那一级。</div>`;
}

// ---------- 某一级 ----------
async function pickMaterial(L, skip = 0) {
  const B = await H.boot();
  const book = B.books?.[0];
  if (!book) return null;
  const units = book.units.filter((u) => L === 1 ? true : L === 2 ? u.chars >= 900 && u.chars <= 2000 : u.chars > 2000 && u.chars <= 4600);
  let skipped = 0;
  for (const u of units) {
    if (L === 1) {
      if (book.units.indexOf(u) > 40) break; // 只在前面的节里找，避免一次扫完全书
      const D = await H.api(`/api/mishu/read/${book.bid}/${u.uid}`);
      let head = "";
      const paras = D.unit.paras.map((p, i) => { if (p.k === "h") head = p.t; return { ...p, i, head }; })
        .filter((p) => p.k === "p" && !/CASE/i.test(p.head) && p.s[1] - p.s[0] + 1 >= 3 && p.s[1] - p.s[0] + 1 <= 10); // CASE 是设问情境，没有「主张」，不拿来练 L1
      for (const p of paras) {
        if (tries()[tkey(1, book.bid, u.uid, p.i)]) continue;
        if (skipped++ < skip) continue;
        return { book, u, D, a: p.s[0], b: p.s[1], p: p.i, limit: 60 };
      }
    } else {
      if (tries()[tkey(L, book.bid, u.uid)]) continue;
      if (skipped++ < skip) continue;
      const D = await H.api(`/api/mishu/read/${book.bid}/${u.uid}`);
      return { book, u, D, a: 0, b: D.unit.sents.length - 1, limit: L === 2 ? 200 : u.chars <= 3000 ? 400 : 600 };
    }
  }
  return null;
}

async function viewLevel(L, fromGo) {
  const { app, esc } = X;
  const [, name, desc] = LEVELS[L - 1] || [];
  if (!name) { location.hash = "#/m/train"; return; }
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/m/train">← 读写阶梯</a><h1>L${L} ${name}</h1><span class="muted small">${desc}</span></div><div class="study-ai" id="mtl"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mtl");
  X.onLeave(() => stopSpeak());
  if (/[?&]jump=1/.test(location.hash) && L > trainLevel()) { T().level = L; X.save(); X.toast(`已跳到 L${L}`); } // 只有点「跳到这一级」才改级别；回低级练习不降级
  if (L >= 4) return viewEssayLevel(box, L, fromGo);
  let skip = 0, M;
  const load = async () => {
    box.innerHTML = `<div class="muted">找材料中…</div>`;
    try { M = await pickMaterial(L, skip); } catch { box.innerHTML = H.needLocal(); return; }
    if (!M) { box.innerHTML = `<div class="empty">这一级的材料都练过了。可以去下一级，或在「教养」里精读。</div>`; return; }
    draw();
  };
  const draw = () => {
    const U = M.D.unit, S = U.sents.slice(M.a, M.b + 1), k = tkey(L, M.book.bid, M.u.uid, M.p);
    let claim = null;
    box.innerHTML = `<div class="st"><div class="muted small">『${esc(M.book.title)}』${esc(U.chTitle)} / ${esc(U.title)} · ${S.length} 句 · ${cnt(S.map((x) => x.t).join(""))} 字 · 已过关 ${passOf(L)}/${PASS}</div>
      <div class="st-btns"><button data-say>▶ 听原文</button><button data-stop>■</button>${M.D.script ? `<a class="link small" href="#/m/read/${M.book.bid}/${M.u.uid}">这一节有中文精读脚本 →</a>` : ""}<span class="sp"></span><button class="mini" data-skip>换一篇</button></div>
      <div class="m-src" lang="ja">${S.map((x) => `<span class="m-s" data-i="${x.i}">${esc(x.t)}</span>`).join("")}</div></div>
      <div class="st">${L === 1 ? `<div class="small"><b>① 点出这一段的「主张」那一句</b>（点句子选中）<span id="mtClaim" class="muted"></span></div>` : ""}
      <div class="small"><b>${L === 1 ? "② " : ""}用日语写${L === 1 ? "这一段的要旨（1 句）" : "要約"}</b>，${M.limit} 字以内，である体</div>
      <textarea class="st-in" id="mtIn" lang="ja" rows="${L === 1 ? 3 : L === 2 ? 6 : 10}"></textarea>
      <div class="st-btns"><span class="m-cnt" id="mtN"></span><span class="sp"></span><button class="act" data-sub>提交批改</button></div><div class="slot"></div></div>`;
    const ta = X.$("#mtIn"), n = X.$("#mtN");
    const upd = () => { const c = cnt(ta.value); n.textContent = `${c} / ${M.limit} 字`; n.classList.toggle("over", c > M.limit); };
    ta.oninput = upd; upd();
    box.querySelector("[data-say]").onclick = async () => { for (const el of box.querySelectorAll(".m-src .m-s")) { el.classList.add("on"); await speak(el.textContent); el.classList.remove("on"); if (!el.isConnected) break; } };
    box.querySelector("[data-stop]").onclick = () => stopSpeak();
    box.querySelector("[data-skip]").onclick = () => { skip++; load(); };
    box.querySelectorAll(".m-src .m-s").forEach((el) => (el.onclick = () => {
      if (L !== 1) return speak(el.textContent);
      claim = +el.dataset.i;
      box.querySelectorAll(".m-src .m-s").forEach((x) => x.classList.toggle("pick", x === el));
      X.$("#mtClaim").textContent = ` 已选第 ${claim} 句`;
    }));
    box.querySelector("[data-sub]").onclick = async (e) => {
      if (!ta.value.trim()) return;
      if (L === 1 && claim == null) return X.toast("先点出主张那一句");
      e.target.disabled = true; e.target.textContent = "AI 对照原文批改中…";
      try {
        const g = await H.api("/api/mishu/train-check", { level: L, bid: M.book.bid, uid: M.u.uid, a: M.a, b: M.b, claim, text: ta.value, limit: M.limit });
        tries()[k] = { text: ta.value, claim, verdict: g.verdict, fb: g.zh, at: Date.now() };
        const t = T(); t.pass ||= {};
        if (g.verdict === "good" && !g.over) t.pass[L] = (t.pass[L] || 0) + 1;
        (g.rewrites || []).forEach((r, i) => r.quote && r.better && H.addRev("rw", `${k.slice(4)}-${i}`, { quote: r.quote, better: r.better, zh: r.zh || "" }));
        H.tick("train", 1);
        let up = "";
        if (t.pass[L] >= PASS && t.level === L && L < 5) { t.level = L + 1; up = `<div class="m-up">🎉 L${L} 已 ${PASS} 次 ✓，升到 L${L + 1}「${LEVELS[L][1]}」</div>`; }
        X.save();
        box.querySelector(".slot").innerHTML = resultHtml(g, S, L) + up + `<div class="st-btns">${fromGo ? `<a class="act" href="#/m/go">继续今天 →</a>` : ""}<button data-next>${up ? `去 L${L + 1} →` : "再来一篇"}</button></div>`;
        if (L === 1 && g.claim?.best) box.querySelectorAll(".m-src .m-s").forEach((x) => x.classList.toggle("best", g.claim.best.includes(+x.dataset.i)));
        box.querySelectorAll(".m-cover [data-src]").forEach((el) => (el.onmouseenter = () => box.querySelectorAll(".m-src .m-s").forEach((x) => x.classList.toggle("hl", el.dataset.src.split(",").includes(x.dataset.i)))));
        box.querySelector("[data-next]").onclick = () => up ? (location.hash = `#/m/train/${L + 1}`) : (skip = 0, load());
        e.target.remove();
      } catch (err) { e.target.disabled = false; e.target.textContent = "提交批改"; X.toast(err.message, 3000); }
    };
  };
  load();
}

function resultHtml(g, S, L) {
  const { esc } = X;
  const V = { good: ["✓", "要点抓住了"], part: ["△", "抓住一部分"], miss: ["✗", "要点没抓住"] }[g.verdict] || ["?", ""];
  return `<div class="why"><b class="m-v ${g.verdict}">${V[0]} ${V[1]}</b> <span class="small ${g.over ? "tc-warn" : "muted"}">${g.chars} / ${g.limit} 字${g.over ? " · 超字数（不算过关）" : ""}</span>${g.copy ? ' <span class="tag">照抄原文偏多</span>' : ""}
    ${L === 1 && g.claim ? `<div class="small">${g.claim.ok ? "✓" : "✗"} 主张句：第 ${(g.claim.best || []).join("・")} 句 — ${esc(g.claim.zh || "")}</div>` : ""}
    <ul class="m-cover">${(g.cover || []).map((c) => `<li class="${c.ok ? "ok" : "tc-warn"}" data-src="${(c.src || []).join(",")}">${c.ok ? "✓" : "✗"} <span lang="ja">${esc(c.point)}</span> <span class="muted small">（第 ${(c.src || []).join("・")} 句）</span> — ${esc(c.zh)}</li>`).join("")}</ul>
    <p>${esc(g.zh || "")}</p>
    ${g.ref ? `<details><summary class="small">AI 参考例（一例，不是标准答案）</summary><div lang="ja" class="ja-ref">${esc(g.ref)}</div>${g.refNote ? `<div class="muted small">${esc(g.refNote)}</div>` : ""}</details>` : ""}
    ${g.rewrites?.length ? `<div class="small"><b>日语表达（已进复习）</b>${g.rewrites.map((r) => `<div class="m-rw"><span lang="ja" class="del">${esc(r.quote)}</span> → <span lang="ja">${esc(r.better)}</span><div class="muted">${esc(r.zh || "")}</div></div>`).join("")}</div>` : ""}</div>`;
}

async function viewEssayLevel(box, L, fromGo) {
  const { esc } = X;
  const B = await H.boot().catch(() => null);
  if (!B) { box.innerHTML = H.needLocal(); return; }
  const open = B.essays.filter((e) => !e.masked).sort((a, b) => (a.school === "nichidai" ? -1 : 0) - (b.school === "nichidai" ? -1 : 0) || b.year - a.year);
  box.innerHTML = `<div class="st">${L === 4 ? `<div class="small">用课题文公开的真题（日大・明治）练「要約 + 自己的见解」。进真题后按 ① 解剖 → ② 要約 → ③ 骨架・作答 → ④ 双 AI 批改 走一遍。筑波的课题文不公开，要自己按出典找原书，所以不放在这里。</div>`
      : `<div class="small">全真：按考试时间一口气写完（日大 90 分）。进真题后直接在 ③ 作答（上方有计时），写完到 ④ 批改。</div>`}
    <div class="muted small">完成 ${passOf(L)} 篇（走完 4 阶算 1 篇）</div></div>
    ${open.map((e) => { const st = H.coll("messay")[`m:e:${e.id}`]?.stage || 0; return `<a class="tc-row" href="#/m/essay/${e.id}${fromGo ? "?go=1" : ""}"><span>${esc(e.title)}${e.ocr ? '<span class="muted small"> · OCR</span>' : ""}${B.guides.includes(e.id) ? '<span class="muted small"> · 伴读就绪</span>' : ""}</span><span class="${st >= 4 ? "tc-ok" : ""}">${st >= 4 ? "✓ 完成" : st ? `到第 ${st + 1} 阶` : "未做"}</span></a>`; }).join("")}`;
}
