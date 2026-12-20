// 未修・教养：书架 + 微单元 3 步（① 中文懂思辨 → ② 原著关键段 Edge TTS 听读 → ③ 正反论点素材卡）。
// 脚本由 tools/mishu-read-gen.mjs 生成（原文按句号由程序从原著取，Gemini 交叉核对）；只超前 3 节滚动续杯（服务端每天最多自动 3 节），
// 「⚡ 立即生成」插队。素材卡存 data/mishu/sync/cards/（随 git 同步）并进 mrev。
import { linkLaws } from "./laws.js?v=51173bffcb";
import { speak, stopSpeak } from "./speak.js?v=51173bffcb";

let X, H;
export function initMishuRead(ctx, h) { X = ctx; H = h; }
const rec = (bid, uid) => (H.coll("mread")[`m:u:${bid}/${uid}`] ||= { step: 0, res: {}, ans: {} });
const peek = (bid, uid) => H.coll("mread")[`m:u:${bid}/${uid}`];
const has = (B, bid, uid) => (B.scripts?.[bid] || []).includes(uid);

// 书里第一节没读完的；控制台「下一个」用
function order(B) { return (B.books || []).flatMap((b) => b.units.map((u) => ({ bid: b.bid, ...u }))); }
export function readNext(B) {
  const u = order(B).find((x) => !peek(x.bid, x.uid)?.done);
  return u && { href: `#/m/read/${u.bid}/${u.uid}?go=1`, label: `${u.chTitle} · ${u.title}${has(B, u.bid, u.uid) ? "" : "（脚本未生成）"}` };
}
// 超前 3 节：当前进度往后 3 节没脚本的，交给服务端（每天最多自动 3 节、串行）
let aheadAt = 0;
export function readAhead(B) {
  if (Date.now() - aheadAt < 10 * 60e3) return;
  aheadAt = Date.now();
  const want = order(B).filter((x) => !peek(x.bid, x.uid)?.done).slice(0, 3).filter((x) => !has(B, x.bid, x.uid)).map(({ bid, uid }) => ({ bid, uid }));
  if (want.length) H.api("/api/mishu/read-ahead", { want }).catch(() => {});
}
const jobState = (j, k) => !j ? null : j.running?.id === k ? "running" : j.queue?.includes(k) ? "queued" : j.recent?.[k]?.status === "error" ? "error" : null;

// 书的分类（书架上的筛选）：小论文对策书 / 法哲学・教养
const CATS = [["all", "全部"], ["essay", "小论文对策书"], ["phil", "法哲学・教养"]];
const catOf = (b) => b.cat || (b.format === "scan" ? "essay" : "phil");
const doneOf = (b) => b.units.filter((u) => peek(b.bid, u.uid)?.done).length;
const bar = (n, all) => `<span class="m-bar"><i style="width:${all ? Math.round((n / all) * 100) : 0}%"></i></span>`;

export async function viewRead(bid, uid) {
  if (bid && uid) return viewUnit(bid, uid.split("?")[0], /[?&]go=1/.test(location.hash));
  if (bid) return viewBook(bid.split("?")[0]);
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>教养</h1><span class="muted small">书架 → 一本书 → 一节。每节：中文先懂思辨 → 听读原著关键段 → 论点卡</span></div><div id="mrd"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mrd");
  let B; try { B = await H.boot(true); } catch { box.innerHTML = H.needLocal("教养书架"); return; }
  readAhead(B);
  if (!B.books?.length) { box.innerHTML = `<div class="empty">书架是空的。</div>`; return; }
  const draw = () => {
    const cat = X.pref.get("mReadCat", "all");
    const L = B.books.filter((b) => cat === "all" || catOf(b) === cat);
    box.innerHTML = `<div class="m-filter">${CATS.map(([k, n]) => `<button data-cat="${k}" class="${k === cat ? "on" : ""}">${n}<span class="muted"> ${k === "all" ? B.books.length : B.books.filter((b) => catOf(b) === k).length}</span></button>`).join("")}</div>
      ${CATS.filter(([k]) => k !== "all" && (cat === "all" || cat === k)).map(([k, n]) => {
        const bs = L.filter((b) => catOf(b) === k); if (!bs.length) return "";
        return `<div class="m-shelf-h">${n}</div><div class="m-shelf">${bs.map((b) => {
          const d = doneOf(b), next = b.units.find((u) => !peek(b.bid, u.uid)?.done);
          return `<a class="m-bookc" href="#/m/read/${b.bid}">
            <div class="m-bookc-t">${esc(b.title)}</div>
            <div class="m-bookc-a">${esc((b.authors || []).join("・"))}${b.publisher ? ` · ${esc(b.publisher)}` : ""}</div>
            <div class="m-bookc-m">${b.chapters.length} 章 · ${b.units.length} 节${b.vertical ? " · 竖排" : ""}${b.format === "scan" ? " · 扫描版" : ""}</div>
            <div class="m-bookc-p">${bar(d, b.units.length)}<span>${d}/${b.units.length}</span></div>
            ${next ? `<div class="m-bookc-n">接着读：${esc(next.title)}</div>` : `<div class="m-bookc-n">全部读完 ✓</div>`}</a>`;
        }).join("")}</div>`;
      }).join("")}
      <div class="muted small" style="margin-top:14px">生成队列：${B.readJobs?.running ? `正在生成 ${B.readJobs.running.id}` : "空闲"} · 今天自动续杯 ${B.readJobs?.auto?.n || 0}/${B.readJobs?.auto?.cap || 3} 节（只比进度超前 3 节）</div>`;
    box.querySelectorAll("[data-cat]").forEach((b) => (b.onclick = () => { X.pref.set("mReadCat", b.dataset.cat); draw(); }));
  };
  draw();
}

// 一本书：章（可折叠）→ 节；筛选：全部 / 没读完 / 读完 / 脚本就绪
const UF = [["all", "全部"], ["todo", "没读完"], ["done", "读完"], ["ready", "脚本就绪"]];
async function viewBook(bid) {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/m/read">← 书架</a><h1 id="mbT">…</h1></div><div id="mbk"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mbk");
  let B; try { B = await H.boot(true); } catch { box.innerHTML = H.needLocal("教养书架"); return; }
  const b = B.books.find((x) => x.bid === bid);
  if (!b) { box.innerHTML = `<div class="empty">没有这本书。</div>`; return; }
  X.$("#mbT").textContent = b.title;
  const J = B.readJobs;
  const draw = () => {
    const f = X.pref.get("mReadF", "all"), d = doneOf(b);
    const pass = (u) => f === "all" || (f === "done" ? !!peek(b.bid, u.uid)?.done : f === "todo" ? !peek(b.bid, u.uid)?.done : has(B, b.bid, u.uid));
    const firstTodo = b.units.find((u) => !peek(b.bid, u.uid)?.done);
    box.innerHTML = `<div class="m-bookhead"><div class="muted small">${esc((b.authors || []).join("・"))}${b.publisher ? ` · ${esc(b.publisher)}` : ""} · ${b.chapters.length} 章 · ${b.units.length} 节${b.vertical ? " · 原书竖排" : ""}</div>
        <div class="m-bookc-p">${bar(d, b.units.length)}<span>读完 ${d}/${b.units.length}</span>${firstTodo ? `<a class="act" href="#/m/read/${b.bid}/${firstTodo.uid}">接着读 →</a>` : ""}</div>
        ${b.note ? `<div class="muted small">${esc(b.note)}</div>` : ""}</div>
      <div class="m-filter">${UF.map(([k, n]) => `<button data-f="${k}" class="${k === f ? "on" : ""}">${n}</button>`).join("")}</div>
      ${b.chapters.map((c) => {
        const us = b.units.filter((u) => u.ch === c.ch), vis = us.filter(pass);
        if (!vis.length) return "";
        const cd = us.filter((u) => peek(b.bid, u.uid)?.done).length, open = f !== "all" || us.includes(firstTodo);
        return `<details class="m-chap" ${open ? "open" : ""}><summary><span class="m-chap-n">${esc(c.n)}</span><span class="m-chap-t">${esc(c.title)}</span><span class="muted small">${cd}/${us.length}</span></summary>
          ${vis.map((u) => {
            const k = `${b.bid}/${u.uid}`, r = peek(b.bid, u.uid), js = jobState(J, k), ok = has(B, b.bid, u.uid);
            const st = r?.done ? `<span class="tc-ok">✓ 读完</span>` : ok ? `<span class="muted">脚本就绪</span>` : js === "running" ? `<span class="tc-warn">生成中…</span>` : js === "queued" ? `<span class="muted">排队中</span>`
              : `<button class="mini" data-gen="${k}">⚡ 生成脚本</button>`;
            return `<div class="m-unit"><a href="#/m/read/${b.bid}/${u.uid}"><span class="m-unit-t">${esc(u.title)}</span><span class="muted small">${u.chars} 字 · 约 ${u.min} 分</span></a>${st}</div>`;
          }).join("")}</details>`;
      }).join("") || `<div class="empty">没有符合筛选的节。</div>`}`;
    box.querySelectorAll("[data-f]").forEach((x) => (x.onclick = () => { X.pref.set("mReadF", x.dataset.f); draw(); }));
    box.querySelectorAll("[data-gen]").forEach((x) => (x.onclick = async () => {
      const [bid2, uid2] = x.dataset.gen.split("/");
      x.disabled = true; x.textContent = "已加入队首…";
      try { await H.api("/api/mishu/read-gen", { bid: bid2, uid: uid2 }); X.toast("已插队，生成约需 5–15 分钟"); } catch (e) { X.toast("出错了：" + e.message, 3000); x.disabled = false; }
    }));
  };
  draw();
}

async function viewUnit(bid, uid, fromGo) {
  const { app, esc } = X;
  app.innerHTML = `<div class="m-rd-head" id="muH"><a class="link" href="#/m/read/${bid}">← 回目录</a></div><div class="study-ai m-rd" id="mu"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mu");
  let D, B; try { [D, B] = await Promise.all([H.api(`/api/mishu/read/${bid}/${uid}`), H.boot().catch(() => null)]); } catch (e) { box.innerHTML = e.data ? `<div class="empty">${esc(e.message)}</div>` : H.needLocal("教养"); return; }
  const U = D.unit, sc = D.script, R = rec(bid, uid);
  const book = B?.books?.find((x) => x.bid === bid), us = book?.units || [], ix = us.findIndex((u) => u.uid === uid);
  const prev = us[ix - 1], next = us[ix + 1];
  X.onLeave(() => stopSpeak());
  // 页头：面包屑（书 / 章）+ 节标题 + 一行说明；字号统一
  X.$("#muH").innerHTML = `<div class="m-rd-crumb"><a class="link" href="#/m/read">书架</a> / <a class="link" href="#/m/read/${bid}">${esc(book?.title || bid)}</a> / ${esc(U.chTitle)}</div>
    <h1 class="m-rd-title">${esc(U.title)}</h1>
    <div class="muted small">${U.chars} 字${ix >= 0 ? ` · 第 ${ix + 1}/${us.length} 节` : ""}${U.ocr ? " · 扫描版 OCR（可能有错字，图表处显示原书扫描页）" : ""}</div>`;
  const navHtml = () => `<div class="m-rd-nav">${prev ? `<a class="link" href="#/m/read/${bid}/${prev.uid}">← 上一节：${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a class="link" href="#/m/read/${bid}/${next.uid}">下一节：${esc(next.title)} →</a>` : ""}</div>`;
  const sent = (i) => U.sents[i]?.t || "";
  const qHtml = (quotes = []) => quotes.map((q) => `<div class="ja-ref m-quote" lang="ja" title="点一下朗读"><span class="m-sn">${q.i[0] === q.i[1] ? q.i[0] : `${q.i[0]}–${q.i[1]}`}</span>${esc(q.ja)}</div>`).join("");
  const warn = (it) => it?.check ? `<div class="m-check">⚠ 核对未通过：${esc(it.check)}</div>` : "";
  // 扫描版的书：图表处显示原书那一页的扫描图（文字识别读不了图），另可展开整节的原书页面
  const pageImg = (pg) => `<img class="m-pg" loading="lazy" src="${H.url(`/api/mishu/book-page/${bid}/${pg}`)}" alt="原书第 ${pg} 页（PDF）">`;
  const figHtml = (pg) => `<figure class="m-fig">${pageImg(pg)}<figcaption>原书这一页有图表（PDF 第 ${pg} 页的扫描图；图里的文字没有转成文字）</figcaption></figure>`;
  // 原书页面三种看法：往下滚 / 从右往左（竖排书默认）/ 从左往右
  const MODES = [["down", "↓ 往下翻"], ["rtl", "← 从右往左"], ["ltr", "→ 从左往右"]];
  const modeKey = `mPageMode.${bid}`, mode = () => X.pref.get(modeKey, book?.vertical ? "rtl" : "down");
  const pagesHtml = () => U.pages ? `<details class="card m-pgv"><summary>看原书页面（PDF 第 ${U.pages[0]}–${U.pages[1]} 页，排版・图表和原书一样）</summary>
      <div class="m-pgbar">${MODES.map(([k, n]) => `<button data-pm="${k}" class="${k === mode() ? "on" : ""}">${n}</button>`).join("")}<span class="sp"></span><button data-pstep="-1" class="m-pside">上一页</button><button data-pstep="1" class="m-pside">下一页</button></div>
      <div class="m-pages m-pages-${mode()}">${Array.from({ length: U.pages[1] - U.pages[0] + 1 }, (_, i) => pageImg(U.pages[0] + i)).join("")}</div></details>` : "";
  const bindPages = (root) => {
    const wrap = root.querySelector(".m-pages"); if (!wrap) return;
    root.querySelectorAll("[data-pm]").forEach((b) => (b.onclick = () => {
      X.pref.set(modeKey, b.dataset.pm);
      root.querySelectorAll("[data-pm]").forEach((x) => x.classList.toggle("on", x === b));
      wrap.className = `m-pages m-pages-${b.dataset.pm}`;
    }));
    root.querySelectorAll("[data-pstep]").forEach((b) => (b.onclick = () => {
      const m = mode(), w = wrap.querySelector(".m-pg")?.getBoundingClientRect().width || 400, k = +b.dataset.pstep;
      if (m === "down") wrap.scrollBy({ top: k * (wrap.querySelector(".m-pg")?.getBoundingClientRect().height || 600), behavior: "smooth" });
      else wrap.scrollBy({ left: (m === "rtl" ? -k : k) * (w + 12), behavior: "smooth" });
    }));
  };
  const rawText = () => U.paras.map((p) => p.k === "fig" ? figHtml(p.pg) : p.k === "h" ? `<div class="m-rd-sub">${esc(p.t)}</div>` : `<p>${U.sents.slice(p.s[0], p.s[1] + 1).map((s) => `<span class="m-s" data-i="${s.i}">${esc(s.t)}</span>`).join("")}</p>`).join("");
  if (!sc) {
    const st = D.status;
    box.innerHTML = `<div class="st"><b>这一节的学习脚本还没生成</b>（${st === "running" ? "正在生成…" : st === "queued" ? `排队中，前面还有 ${D.ahead} 个` : st === "error" ? `上次失败：${esc(D.error || "")}` : "没在队列里"}）
      <div class="st-btns">${st === "running" || st === "queued" ? "" : `<button class="act" data-gen>⚡ 立即生成</button>`}<a class="link" href="#/m/read">回书架</a></div>
      <div class="muted small">等的时候可以先读原文（点句子朗读）。</div></div><div class="m-rd-text" lang="ja">${rawText()}</div>${pagesHtml()}${navHtml()}`;
    bindPages(box);
    box.querySelector("[data-gen]")?.addEventListener("click", async (e) => {
      e.target.disabled = true;
      try { await H.api("/api/mishu/read-gen", { bid, uid }); X.toast("已插队"); viewUnit(bid, uid, fromGo); } catch (err) { X.toast(err.message, 3000); e.target.disabled = false; }
    });
    box.querySelectorAll(".m-s").forEach((s) => (s.onclick = () => speak(s.textContent)));
    if (st === "running" || st === "queued") { const t = setTimeout(() => location.hash.includes(`/m/read/${bid}/${uid}`) && viewUnit(bid, uid, fromGo), 20e3); X.onLeave(() => clearTimeout(t)); }
    return;
  }
  const stage = X.pref.get(`mread.stage.${bid}/${uid}`, 0);
  const tabs = [["① 中文懂思辨", "say"], ["② 听读原著", "read"], ["③ 论点卡", "card"]];
  const render = (s) => {
    X.pref.set(`mread.stage.${bid}/${uid}`, s);
    box.innerHTML = `<div class="m-tabs">${tabs.map(([n], i) => `<button data-tab="${i}" class="${i === s ? "on" : ""}">${n}</button>`).join("")}<span class="sp"></span><span class="muted small">核对：${esc(sc.verified?.by || "")} · ${sc.verified?.items || 0} 项${sc.verified?.ng ? ` · ⚠ ${sc.verified.ng} 项未通过` : " · 全部通过"}</span></div><div id="muB"></div>${navHtml()}`;
    box.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => render(+b.dataset.tab)));
    const body = X.$("#muB");
    if (s === 0) stageSay(body); else if (s === 1) stageRead(body); else stageCard(body);
    body.querySelectorAll(".m-quote").forEach((el) => (el.onclick = () => speak(el.textContent.replace(/^\d+(–\d+)?/, ""))));
    linkLaws(body);
  };
  const stageSay = (body) => {
    const steps = sc.steps;
    let n = Math.min(R.step || 0, steps.length);
    const one = (st, i) => {
      if (st.k === "say") return `<div class="st m-say">${warn(st)}<div>${X.mdHtml(st.zh)}</div>${st.terms?.length ? `<div class="m-terms">${st.terms.map((t) => `<span class="tag" lang="ja" title="${esc(t.yomi || "")}">${esc(t.ja)}</span> ${esc(t.zh)}`).join("　")}</div>` : ""}<details><summary class="small muted">原文出处</summary>${qHtml(st.quotes)}</details></div>`;
      const a = R.ans[i], res = R.res[i];
      return `<div class="st m-ask" data-ask="${i}">${warn(st)}<div class="q">🤔 ${esc(st.q)}</div>
        ${res ? `<div class="st-key"><b>${{ good: "✓ 答对了", partial: "△ 对了一部分", miss: "✗ 没答到" }[res] || ""}</b><div class="muted small">你的回答：${esc(a?.a || "")}</div>${a?.fb ? `<div>${esc(a.fb)}</div>` : ""}<div><b>模范答案</b> ${esc(st.a)}</div>${qHtml(st.quotes)}</div>`
          : `<textarea class="st-in" placeholder="用中文写你的想法"></textarea><div class="st-btns"><button class="act" data-chk>提交（AI 对照原文）</button><button data-self>直接看答案</button></div>`}</div>`;
    };
    const intro = `<div class="st m-intro">${warn(sc.intro)}<b>这一节在问什么</b><div>${X.mdHtml(sc.intro?.zh || "")}</div></div>`;
    const draw = () => {
      body.innerHTML = intro + steps.slice(0, n + 1).map(one).join("") +
        (n < steps.length - 1 ? `<div class="st-btns"><button class="act" data-next ${steps[n]?.k === "ask" && !R.res[n] ? "disabled" : ""}>继续 →</button></div>`
          : `<div class="st-btns"><button class="act" data-tab-go="1">下一步：听读原著 →</button></div>`) +
        `<details class="card m-askai"><summary>问 AI（只按这一节原文回答）</summary><textarea class="st-in" id="muQ" placeholder="哪里没懂？"></textarea><div class="st-btns"><button data-qa>提问</button></div><div id="muA">${(R.qa || []).map((x) => `<div class="qa"><b>问</b> ${esc(x.q)}<div>${X.mdHtml(x.a)}</div></div>`).join("")}</div></details>`;
      body.querySelector("[data-next]")?.addEventListener("click", () => { n++; R.step = n; H.tick(); draw(); body.lastElementChild.previousElementSibling?.scrollIntoView({ block: "nearest" }); });
      body.querySelector("[data-tab-go]")?.addEventListener("click", () => { R.step = steps.length; H.tick(); render(1); });
      body.querySelectorAll("[data-ask]").forEach((el) => {
        const i = +el.dataset.ask, st = steps[i], ta = el.querySelector("textarea");
        const fin = (res, a) => {
          R.res[i] = res; R.ans[i] = a;
          if (res !== "good") H.addRev("read", `${bid}/${uid}#${i}`, { q: st.q, a: st.a, ja: st.quotes?.[0]?.ja || "" });
          H.tick(); X.save(); draw();
        };
        el.querySelector("[data-chk]")?.addEventListener("click", async (e) => {
          const v = ta.value.trim(); if (!v) return;
          e.target.disabled = true; e.target.textContent = "AI 对照原文中…";
          try { const g = await H.api("/api/mishu/read-check", { bid, uid, i, answer: v }); fin(g.level === "good" ? "good" : g.level === "part" ? "partial" : "miss", { a: v, fb: g.zh, tag: g.tag }); }
          catch (err) { e.target.disabled = false; e.target.textContent = "提交（AI 对照原文）"; X.toast(err.message, 3000); }
        });
        el.querySelector("[data-self]")?.addEventListener("click", () => {
          el.querySelector(".st-btns").outerHTML = `<div class="st-key"><b>模范答案</b> ${esc(st.a)}${qHtml(st.quotes)}</div><div class="st-btns"><button data-sg="good">我想对了</button><button data-sg="partial">对一部分</button><button data-sg="miss">没想到</button></div>`;
          el.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => fin(b.dataset.sg, { a: ta.value.trim(), self: true })));
        });
      });
      body.querySelector("[data-qa]").onclick = async (e) => {
        const q = X.$("#muQ").value.trim(); if (!q) return;
        e.target.disabled = true; e.target.textContent = "回答中…";
        try { const r = await H.api("/api/mishu/read-ask", { bid, uid, q, history: R.qa || [] }); (R.qa ||= []).push({ q, a: r.a }); H.tick(); X.save(); draw(); body.querySelector(".m-askai").open = true; }
        catch (err) { X.toast(err.message, 3000); e.target.disabled = false; e.target.textContent = "提问"; }
      };
      body.querySelectorAll(".m-quote").forEach((el) => (el.onclick = () => speak(el.textContent.replace(/^\d+(–\d+)?/, ""))));
      linkLaws(body);
    };
    draw();
  };
  const stageRead = (body) => {
    body.innerHTML = `<div class="muted small">原著的核心段落：先听（Edge 神经语音）再看译文。点「▶ 全部连读」按顺序读完。</div>
      <div class="st-btns"><button class="act" data-all>▶ 全部连读</button><button data-stop>■ 停</button></div>` +
      sc.read.map((r, i) => `<div class="st m-readp">${warn(r)}<div class="ja-ref m-big" lang="ja" data-rd="${i}">${esc(r.quotes.map((q) => q.ja).join(""))}</div>
        <details><summary class="small">中文译文・为什么是核心</summary><div>${esc(r.zh)}</div><div class="muted small">${esc(r.why)}</div></details></div>`).join("") +
      `<details class="card"><summary>整节原文</summary><div class="m-rd-text" lang="ja">${rawText()}</div></details>${pagesHtml()}
      <div class="st-btns"><button class="act" data-tab-go>下一步：论点卡 →</button></div>`;
    body.querySelectorAll("[data-rd]").forEach((el) => (el.onclick = () => { H.tick(); speak(el.textContent); }));
    body.querySelectorAll(".m-s").forEach((s) => (s.onclick = () => speak(s.textContent)));
    body.querySelector("[data-all]").onclick = async () => { const tok = Date.now(); body.dataset.tok = tok; for (const el of body.querySelectorAll("[data-rd]")) { if (body.dataset.tok != tok) break; el.classList.add("on"); await speak(el.textContent); el.classList.remove("on"); } H.tick(); };
    body.querySelector("[data-stop]").onclick = () => { body.dataset.tok = 0; stopSpeak(); };
    body.querySelector("[data-tab-go]").onclick = () => { R.heard = X.today(); H.tick(); render(2); };
    bindPages(body);
  };
  const stageCard = (body) => {
    const base = sc.card || {}, mine = D.card || {};
    const F = [["topic", "论点（日语）"], ["thesisA", "A 立场与理由"], ["thesisB", "B 批判・对立立场"], ["balancePoint", "分岐点"], ["sampleJa", "小论文可用的一句（である体）"], ["mine", "我自己的看法 / 例子"]];
    body.innerHTML = `${warn(base)}<div class="muted small">AI 按原文写的草稿，改成自己的话再保存（保存后进入复习，随同步走）。</div><details><summary class="small muted">原文依据</summary>${qHtml(base.quotes || [])}</details>
      <div class="m-card-f">${F.map(([k, n]) => `<label>${n}<textarea data-f="${k}" rows="${k === "topic" ? 1 : 3}" ${k === "topic" || k === "sampleJa" ? 'lang="ja"' : ""}>${esc(mine[k] ?? base[k] ?? "")}</textarea></label>`).join("")}</div>
      ${base.relatedLaws?.length ? `<div class="muted small">原文提到的法令：${esc(base.relatedLaws.join("、"))}</div>` : ""}
      <div class="st-btns"><button class="act" data-save>保存论点卡并完成这一节</button>${D.card ? `<span class="muted small">上次保存：${new Date(D.card.t).toLocaleString()}</span>` : ""}</div>`;
    body.querySelector("[data-save]").onclick = async (e) => {
      const card = { relatedLaws: base.relatedLaws || [] };
      body.querySelectorAll("[data-f]").forEach((t) => (card[t.dataset.f] = t.value.trim()));
      e.target.disabled = true;
      try {
        await H.api(`/api/mishu/card/${bid}/${uid}`, card, "PUT");
        H.addRev("card", `${bid}/${uid}`, { topic: card.topic, thesisA: card.thesisA, thesisB: card.thesisB, balancePoint: card.balancePoint, sampleJa: card.sampleJa });
        const first = !R.done;
        R.done = X.today();
        H.tick("read", first ? 1 : 0);
        X.toast("已保存，这一节完成 ✓");
        body.querySelector(".st-btns").innerHTML = `${fromGo ? `<a class="act" href="#/m/go">继续今天 →</a>` : ""}<a class="link" href="#/m/read">回书架</a>`;
      } catch (err) { e.target.disabled = false; X.toast(err.message, 3000); }
    };
  };
  render(stage);
}
