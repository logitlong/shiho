// 未修・教养：书架 → 一本书 → 一节。一节四步：① 读前（问题・关键词・先猜）→ ② 精读（假名・点词・点句子拆解・段落思路）
// → ③ 思维训练（抓主张・论证地图・思考题・日语要旨）→ ④ 收获（论点卡/方法卡・可借用的表达・相关真题）。
// 学习包由 tools/mishu-read-gen.mjs 生成（原文按句号由程序从原著取，Gemini 交叉核对）；只超前 3 节滚动续杯（服务端每天最多自动 3 节），
// 「⚡ 立即生成」插队。读音来自本机词典（tools/mishu-ja.mjs）。卡片存 data/mishu/sync/cards/（随 git 同步）；生词・表达・卡片进 mrev。
import { linkLaws } from "./laws.js?v=0cb44e4993";
import { speak, stopSpeak } from "./speak.js?v=0cb44e4993";

let X, H;
export function initMishuRead(ctx, h) { X = ctx; H = h; }
const rec = (bid, uid) => (H.coll("mread")[`m:u:${bid}/${uid}`] ||= { step: 0, res: {}, ans: {} });
const peek = (bid, uid) => H.coll("mread")[`m:u:${bid}/${uid}`];
const has = (B, bid, uid) => (B.scripts?.[bid] || []).includes(uid);

// 书里第一节没读完的；控制台「下一个」用
function order(B) { return (B.books || []).flatMap((b) => b.units.map((u) => ({ bid: b.bid, ...u }))); }
export function readNext(B) {
  const u = order(B).find((x) => !peek(x.bid, x.uid)?.done);
  return u && { href: `#/m/read/${u.bid}/${u.uid}?go=1`, label: `${u.chTitle} · ${u.title}${has(B, u.bid, u.uid) ? "" : "（学习包未生成）"}` };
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
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>教养</h1><span class="muted small">书架 → 一本书 → 一节。每节四步：读前 → 精读（假名・点词・语法拆解）→ 思维训练 → 收获</span></div><div id="mrd"><div class="muted">载入中…</div></div>`;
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
      ${wordBook()}
      <div class="muted small" style="margin-top:14px">生成队列：${B.readJobs?.running ? `正在生成 ${B.readJobs.running.id}` : "空闲"} · 今天自动续杯 ${B.readJobs?.auto?.n || 0}/${B.readJobs?.auto?.cap || 3} 节（只比进度超前 3 节）</div>`;
    box.querySelectorAll("[data-cat]").forEach((b) => (b.onclick = () => { X.pref.set("mReadCat", b.dataset.cat); draw(); }));
    box.querySelectorAll("[data-wdel]").forEach((b) => (b.onclick = () => { delete H.coll("mrev")[b.dataset.wdel]; X.save(); draw(); box.querySelector(".m-wordbook").open = true; }));
  };
  draw();
}

// 生词本・表达本（精读时点「＋生词本」「＋表达本」加进来的；按复习进度出现在「今天 → 复习」）
function wordBook() {
  const { esc } = X, R = Object.entries(H.coll("mrev"));
  const W = R.filter(([, v]) => v.kind === "word").sort((a, b) => String(a[1].due).localeCompare(String(b[1].due)));
  const E = R.filter(([, v]) => v.kind === "expr");
  if (!W.length && !E.length) return `<div class="muted small" style="margin-top:14px">生词本・表达本还是空的：精读时点词 →「＋生词本」，④ 收获里「＋表达本」。</div>`;
  return `<details class="card m-wordbook"><summary>生词本 ${W.length} 个 · 表达本 ${E.length} 个 <span class="muted small">（按复习进度出现在「今天 → 复习」）</span></summary>
    ${W.length ? `<div class="m-wb">${W.map(([k, v]) => `<div class="m-wbrow"><span lang="ja" class="m-vja">${esc(v.ja)}</span><span class="m-vy">${esc(v.yomi || "")}</span><span>${esc(v.zh || "")}</span><span class="muted small">下次 ${esc(v.due || "")}</span><button class="mini" data-wdel="${esc(k)}" title="从生词本删掉">✕</button></div>`).join("")}</div>` : ""}
    ${E.length ? `<div class="m-wb">${E.map(([k, v]) => `<div class="m-wbrow"><span lang="ja" class="m-vja">${esc(v.pat || v.ja)}</span><span lang="ja" class="small">${esc(v.ja)}</span><span>${esc(v.zh || "")}</span><span class="muted small">下次 ${esc(v.due || "")}</span><button class="mini" data-wdel="${esc(k)}" title="从表达本删掉">✕</button></div>`).join("")}</div>` : ""}</details>`;
}

// 一本书：章（可折叠）→ 节；筛选：全部 / 没读完 / 读完 / 学习包就绪
const UF = [["all", "全部"], ["todo", "没读完"], ["done", "读完"], ["ready", "学习包就绪"]];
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
            const st = r?.done ? `<span class="tc-ok">✓ 读完</span>` : ok ? `<span class="muted">学习包就绪</span>` : js === "running" ? `<span class="tc-warn">生成中…</span>` : js === "queued" ? `<span class="muted">排队中</span>`
              : `<button class="mini" data-gen="${k}">⚡ 生成学习包</button>`;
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


// ---------- 一节：① 读前 → ② 精读 → ③ 思维 → ④ 收获（docs/未修模块改造方案.md 五.3） ----------
const TABS = [["read0", "① 读前"], ["read1", "② 精读"], ["read2", "③ 思维训练"], ["read3", "④ 收获"]];
const FURI = [["all", "全部"], ["mine", "只标生词"], ["off", "关"]];
const ROLE_CLS = { 主题: "subj", 主语: "subj", 谓语: "pred", 宾语: "obj", 补语: "obj", 定语: "attr", 状语: "adv", 接续: "oth", 插入: "oth", 引用: "oth" };
const PROLE_CLS = { 提问: "q", 主张: "c", 结论: "c", 理由: "r", 例证: "e", 引用: "e", 让步: "k", 反驳: "k", 转折: "k", 说明: "n" };
const wordKey = (b) => `m:r:word:${b}`;
const sumLimit = (chars) => (chars <= 2000 ? 100 : chars <= 5000 ? 150 : 200);
const HAS_KANJI = /[㐀-鿿豈-﫿々]/;
const nch = (t) => [...String(t || "").replace(/\s/g, "")].length;

async function viewUnit(bid, uid, fromGo) {
  const { app, esc } = X;
  app.innerHTML = `<div class="m-rd-head" id="muH"><a class="link" href="#/m/read/${bid}">← 回目录</a></div><div class="study-ai m-rd" id="mu"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mu");
  let D, B, RB;
  try { [D, B, RB] = await Promise.all([H.api(`/api/mishu/read/${bid}/${uid}`), H.boot().catch(() => null), H.api(`/api/mishu/ruby/${bid}/${uid}`).catch(() => null)]); }
  catch (e) { box.innerHTML = e.data ? `<div class="empty">${esc(e.message)}</div>` : H.needLocal("教养"); return; }
  const here = () => location.hash.split("?")[0] === `#/m/read/${bid}/${uid}`;
  const U = D.unit, R = rec(bid, uid), NS = U.sents.length;
  const sc = D.script?.v >= 2 ? D.script : null;
  const SX = D.sentx || {};
  let TK = RB?.sents || null, VY = RB?.vocab || [];
  let GL = null, glossSt = "", glossBusy = false;
  const book = B?.books?.find((x) => x.bid === bid), us = book?.units || [], ix = us.findIndex((u) => u.uid === uid);
  const prev = us[ix - 1], next = us[ix + 1];
  X.onLeave(() => { stopSpeak(); closePop(); });
  const sent = (i) => U.sents[i]?.t || "";
  const chk = (k) => sc?.checks?.[k] ? `<div class="m-check">⚠ 核对未通过：${esc(sc.checks[k])}</div>` : "";
  const qHtml = (quotes = []) => quotes.map((q) => `<div class="ja-ref m-quote" lang="ja" data-say><span class="m-sn">${q.i[0] === q.i[1] ? q.i[0] : `${q.i[0]}–${q.i[1]}`}</span>${esc(q.ja)}</div>`).join("");
  const src = (quotes, label = "原文依据") => quotes?.length ? `<details class="m-src"><summary>${label}</summary>${qHtml(quotes)}</details>` : "";

  X.$("#muH").innerHTML = `<div class="m-rd-crumb"><a class="link" href="#/m/read">书架</a> / <a class="link" href="#/m/read/${bid}">${esc(book?.title || bid)}</a> / ${esc(U.chTitle)}</div>
    <h1 class="m-rd-title">${esc(U.title)}</h1>
    <div class="muted small">${U.chars} 字${ix >= 0 ? ` · 第 ${ix + 1}/${us.length} 节` : ""}${U.ocr ? " · 扫描版 OCR（个别字可能认错，读音跟着错；图表处显示原书扫描页）" : ""}${sc ? ` · 学习包核对：${esc(sc.verified?.by || "")}${sc.verified?.ng ? ` · ⚠ ${sc.verified.ng} 项未通过` : " · 全部通过"}` : ""}</div>`;
  const navHtml = () => `<div class="m-rd-nav">${prev ? `<a class="link" href="#/m/read/${bid}/${prev.uid}">← 上一节：${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a class="link" href="#/m/read/${bid}/${next.uid}">下一节：${esc(next.title)} →</a>` : ""}</div>`;

  // 学习包状态（没有学习包时 ①③④ 的大部分要等它）
  const genBox = (what) => {
    const st = D.status;
    return `<div class="st m-genbox"><b>${what}要等这一节的「学习包」</b>（${st === "running" ? "正在生成…约 5–15 分钟" : st === "queued" ? `排队中，前面还有 ${D.ahead} 个` : st === "error" ? `上次失败：${esc(D.error || "")}` : "还没生成"}）
      <div class="muted small">学习包 = 关键词・段落思路・难句拆解・论证地图・思考题・可借用的表达・卡片草稿，全部挂原文句号，Gemini 核对过。② 精读不用等：假名・点词・点句子拆解现在就能用。</div>
      <div class="st-btns">${st === "running" || st === "queued" ? "" : `<button class="act" data-gen>⚡ 立即生成学习包</button>`}</div></div>`;
  };
  const bindGen = (root) => root.querySelector("[data-gen]")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    try { await H.api("/api/mishu/read-gen", { bid, uid }); X.toast("已插队，约 5–15 分钟"); viewUnit(bid, uid, fromGo); } catch (err) { X.toast(err.message, 3000); e.target.disabled = false; }
  });
  if (!sc && (D.status === "running" || D.status === "queued")) { const t = setInterval(async () => { if (!here()) return clearInterval(t); try { const d = await H.api(`/api/mishu/read/${bid}/${uid}`); if (d.script?.v >= 2) { clearInterval(t); viewUnit(bid, uid, fromGo); } } catch {} }, 30e3); X.onLeave(() => clearInterval(t)); }

  // ---------- 扫描页 ----------
  const pageImg = (pg) => `<img class="m-pg" loading="lazy" src="${H.url(`/api/mishu/book-page/${bid}/${pg}`)}" alt="原书第 ${pg} 页（PDF）">`;
  const figHtml = (pg) => `<figure class="m-fig">${pageImg(pg)}<figcaption>原书这一页有图表（PDF 第 ${pg} 页的扫描图；图里的文字没有转成文字）</figcaption></figure>`;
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

  // ---------- 正文（分词・假名・生词・关键词・核心句・难句） ----------
  const KW = (sc?.vocab || []).map((v) => v.ja).filter(Boolean);
  const CORE = new Set(sc?.core || []), HARD = new Set(sc?.hard || []);
  const inBook = (b) => !!H.coll("mrev")[wordKey(b)];
  const rubyTok = (sf, rb) => {
    if (!rb) return esc(sf);
    let o = "", p = 0;
    for (const [a, b, r] of rb) { o += esc(sf.slice(p, a)) + `<ruby>${esc(sf.slice(a, b))}<rt>${esc(r)}</rt></ruby>`; p = b; }
    return o + esc(sf.slice(p));
  };
  const sentHtml = (i) => {
    const t = sent(i), toks = TK?.[i];
    const kwR = []; for (const k of KW) { let p = 0; while ((p = t.indexOf(k, p)) >= 0) { kwR.push([p, p + k.length]); p += k.length; } }
    let inner;
    if (!toks) inner = esc(t);
    else {
      let off = 0; inner = "";
      for (const [sf, rb, base, yomi] of toks) {
        const a = off, b = off + sf.length; off = b;
        const kw = kwR.some(([x, y]) => a < y && b > x);
        const h = rubyTok(sf, rb);
        inner += base ? `<span class="w${kw ? " m-kw" : ""}${inBook(base) ? " mine" : ""}" data-b="${esc(base)}" data-y="${esc(yomi)}">${h}</span>` : (rb || kw ? `<span class="${kw ? "m-kw" : ""}">${h}</span>` : h);
      }
    }
    return `<span class="m-s${CORE.has(i) ? " core" : ""}" data-i="${i}">${inner}${HARD.has(i) ? `<button class="m-hard" data-hard="${i}" title="难句：点开语法拆解">拆</button>` : ""}</span>`;
  };
  const paraRole = new Map((sc?.paras || []).map((x) => [x.p, x]));
  const textHtml = () => U.paras.map((p, pi) => {
    if (p.k === "fig") return figHtml(p.pg);
    if (p.k === "h") return `<div class="m-rd-sub">${esc(p.t)}</div>`;
    const r = paraRole.get(pi);
    const ss = []; for (let i = p.s[0]; i <= p.s[1]; i++) ss.push(sentHtml(i));
    return `<div class="m-para" data-p="${pi}">${r ? `<div class="m-prole"><span class="m-role r-${PROLE_CLS[r.role] || "n"}">${esc(r.role)}</span>${esc(r.zh)}</div>` : ""}<p>${ss.join("")}</p></div>`;
  }).join("");

  // ---------- 一句：中文 + 语法拆解 ----------
  const sxHtml = (a) => {
    if (!a) return "";
    const parts = a.parts || [];
    const core = new Set(a.core || []);
    return `<div class="m-sx">
      <div class="m-sx-zh"><b>中文</b> ${esc(a.zh)}</div>
      ${parts.length ? `<div class="m-sx-h">成分拆解 <span class="muted small">（颜色：<i class="r-subj">主语/主题</i> <i class="r-pred">谓语</i> <i class="r-obj">宾语/补语</i> <i class="r-attr">定语</i> <i class="r-adv">状语</i> <i class="r-oth">接续/插入/引用</i>；粗框 = 主干；→n = 修饰第 n 段）</span></div>
        <div class="m-sx-parts" lang="ja">${parts.map((p, n) => `<span class="m-sx-p r-${ROLE_CLS[p.r] || "oth"}${core.has(n) ? " core" : ""}"><b>${n + 1} ${esc(p.r)}${p.to != null ? ` →${p.to + 1}` : ""}</b><span class="t">${esc(p.t)}</span><small>${esc(p.zh)}</small></span>`).join("")}</div>
        ${core.size ? `<div class="m-sx-core"><b>主干</b> <span lang="ja">${[...core].sort((x, y) => x - y).map((n) => esc(parts[n]?.t || "")).join(" … ")}</span></div>` : ""}`
        : a.noParts ? `<div class="muted small">这一句的成分拆解没对上原文（程序核对不通过），只给中文和语法点。</div>` : ""}
      ${a.gram?.length ? `<div class="m-sx-h">语法・表达</div><ul class="m-sx-g">${a.gram.map((g) => `<li><b lang="ja">${esc(g.pat)}</b> <span class="muted small" lang="ja">（原句：${esc(g.t)}）</span> ${esc(g.zh)}</li>`).join("")}</ul>` : ""}
      <div class="muted small">AI 讲解（Opus 5.5），成分由程序核对与原句一字不差。</div></div>`;
  };
  const openSent = async (i, anchor) => {
    const host = (anchor?.closest(".m-para") || box.querySelector(`.m-s[data-i="${i}"]`)?.closest(".m-para"));
    if (!host) return;
    box.querySelectorAll(".m-s.sel").forEach((x) => x.classList.remove("sel"));
    box.querySelector(`.m-s[data-i="${i}"]`)?.classList.add("sel");
    box.querySelectorAll(".m-sxbox").forEach((x) => x.remove());
    const el = document.createElement("div");
    el.className = "m-sxbox";
    el.innerHTML = `<div class="m-sx-top"><span class="muted small">第 ${i} 句</span><button data-sx-say>▶ 朗读</button>${SX[i] ? "" : `<button class="act" data-sx-go>中文 + 语法拆解（AI，约 20–40 秒）</button>`}<span class="sp"></span><button data-sx-x>✕</button></div><div class="m-sx-body">${sxHtml(SX[i])}</div>`;
    host.after(el);
    el.querySelector("[data-sx-say]").onclick = () => speak(sent(i));
    el.querySelector("[data-sx-x]").onclick = () => { el.remove(); box.querySelector(`.m-s[data-i="${i}"]`)?.classList.remove("sel"); };
    el.querySelector("[data-sx-go]")?.addEventListener("click", async (e) => {
      e.target.disabled = true; e.target.textContent = "AI 拆解中…";
      try { SX[i] = await H.api("/api/mishu/sent", { bid, uid, i }); H.tick(); if (el.isConnected) { e.target.remove(); el.querySelector(".m-sx-body").innerHTML = sxHtml(SX[i]); } }
      catch (err) { X.toast(err.message, 3000); e.target.disabled = false; e.target.textContent = "重试"; }
    });
  };

  // ---------- 点词：读音・辞书形・本节语境里的意思・＋生词本 ----------
  let pop = null;
  function closePop() { pop?.remove(); pop = null; }
  const loadGloss = async () => {
    if (GL || glossBusy) return;
    glossBusy = true; glossSt = "building";
    for (let n = 0; n < 40 && here(); n++) {
      try {
        const g = await H.api(`/api/mishu/gloss/${bid}/${uid}`);
        if (g.status === "ready") {
          GL = g.words || {}; glossSt = "ready"; refreshPop();
          // 释义那一步顺带改了词典读错的读音：重新取一次分词，正文重画
          if (g.fixN > 0 && RB && RB.fixN !== g.fixN) { try { RB = await H.api(`/api/mishu/ruby/${bid}/${uid}`); TK = RB.sents; VY = RB.vocab || []; const T = box.querySelector("#muT"); if (T && here()) T.innerHTML = textHtml(); } catch {} }
          return;
        } if (g.status === "error") { glossSt = "error:" + (g.error || ""); refreshPop(); return; } }
      catch { glossSt = "error:读不到"; refreshPop(); return; }
      glossSt = "building"; refreshPop();
      await new Promise((r) => setTimeout(r, 6000));
    }
    glossBusy = false;
  };
  let popWord = null;
  const vocabOf = (b, sf) => (sc?.vocab || []).find((v) => v.ja === b || v.ja === sf);
  const popHtml = ({ b, y, sf, i }) => {
    const g = GL?.[b], v = vocabOf(b, sf), mine = inBook(b);
    const mean = g ? `<div class="m-pop-zh">${esc(g.zh)}</div>${g.note ? `<div class="small">${esc(g.note)}</div>` : ""}`
      : glossSt === "ready" ? `<div class="muted small">没有这个词的释义（多半是基础词或专有名词）</div>`
      : glossSt.startsWith("error") ? `<div class="muted small">释义没生成出来：${esc(glossSt.slice(6))}</div>` : `<div class="muted small">本节词释义生成中（第一次打开这一节约 1 分钟）…</div>`;
    return `<div class="m-pop-h"><span class="m-pop-w" lang="ja">${esc(sf)}</span><span class="m-pop-y">${HAS_KANJI.test(sf) ? esc(y || "") : ""}</span>${b !== sf ? `<span class="muted small">辞书形 <span lang="ja">${esc(b)}</span></span>` : ""}</div>
      ${mean}${v ? `<div class="m-pop-kw"><b>本节关键词</b> ${esc(v.zh)}${v.note ? `：${esc(v.note)}` : ""}</div>` : ""}
      <div class="st-btns"><button data-pw-say>▶ 读</button><button data-pw-add class="${mine ? "on" : "act"}">${mine ? "✓ 在生词本里" : "＋ 生词本"}</button><button data-pw-sent>这一句：中文・拆解</button></div>
      <div class="muted small">读音来自本机词典；意思是 AI 按本节语境给的（Sonnet 5.5）。</div>`;
  };
  function refreshPop() { if (pop && popWord) { pop.innerHTML = popHtml(popWord); bindPop(); } }
  function bindPop() {
    const w = popWord;
    pop.querySelector("[data-pw-say]").onclick = () => speak(w.sf);
    pop.querySelector("[data-pw-add]").onclick = () => {
      if (inBook(w.b)) { delete H.coll("mrev")[wordKey(w.b)]; X.save(); }
      else H.addRev("word", w.b, { ja: w.b, sf: w.sf, yomi: w.y, zh: GL?.[w.b]?.zh || vocabOf(w.b, w.sf)?.zh || "", note: GL?.[w.b]?.note || "", ex: sent(w.i), src: `${bid}/${uid}`, title: U.title });
      box.querySelectorAll(`.w[data-b="${CSS.escape(w.b)}"]`).forEach((x) => x.classList.toggle("mine", inBook(w.b)));
      refreshPop();
    };
    pop.querySelector("[data-pw-sent]").onclick = () => { const i = w.i; closePop(); openSent(i); };
  }
  const openWord = (el) => {
    closePop();
    const s = el.closest(".m-s");
    popWord = { b: el.dataset.b, y: el.dataset.y, sf: [...el.childNodes].map((n) => n.nodeName === "RUBY" ? n.firstChild.textContent : n.textContent).join(""), i: +s.dataset.i };
    pop = document.createElement("div");
    pop.className = "m-pop";
    pop.innerHTML = popHtml(popWord);
    document.body.appendChild(pop);
    const r = el.getBoundingClientRect(), pw = Math.min(340, window.innerWidth - 16);
    pop.style.width = pw + "px";
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.left)) + "px";
    const below = r.bottom + 6, h = pop.getBoundingClientRect().height;
    pop.style.top = (below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below) + "px";
    bindPop();
    loadGloss();
  };
  const onDocDown = (e) => { if (pop && !pop.contains(e.target) && !e.target.closest?.(".w")) closePop(); };
  document.addEventListener("mousedown", onDocDown); window.addEventListener("scroll", closePop, { passive: true });
  X.onLeave(() => { document.removeEventListener("mousedown", onDocDown); window.removeEventListener("scroll", closePop); });

  // ---------- 各步 ----------
  const stageKey = `mread.stage.${bid}/${uid}`;
  const render = (s) => {
    X.pref.set(stageKey, s);
    stopSpeak(); closePop();
    box.innerHTML = `<div class="m-tabs m-steps">${TABS.map(([, n], i) => `<button data-tab="${i}" class="${i === s ? "on" : ""}">${n}</button>`).join("")}</div><div id="muB"></div>${navHtml()}`;
    box.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => render(+b.dataset.tab)));
    const body = X.$("#muB");
    [stage0, stage1, stage2, stage3][s](body);
    body.querySelectorAll("[data-say]").forEach((el) => (el.onclick = () => speak(el.textContent.replace(/^\d+(–\d+)?/, ""))));
    body.querySelectorAll("[data-next-tab]").forEach((b) => (b.onclick = () => { render(+b.dataset.nextTab); window.scrollTo({ top: 0 }); }));
    bindGen(body);
  };
  const goto = (i) => {
    render(1);
    const el = box.querySelector(`.m-s[data-i="${i}"]`);
    if (el) { el.scrollIntoView({ block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 2000); }
  };
  const nextBtn = (to, label) => `<div class="st-btns m-stepnext"><button class="act" data-next-tab="${to}">${label}</button></div>`;

  // ① 读前：问题・关键词・先猜一猜
  const stage0 = (body) => {
    const pred = `<div class="st"><b>先猜一猜</b> <span class="muted small">读之前用一句话写下你觉得作者会怎么回答（中文日语都行，不评分，读完在 ③ 回看）</span>
      <textarea class="st-in" id="muPred" rows="2" placeholder="我猜作者会说…">${esc(R.pred || "")}</textarea></div>`;
    if (!sc) { body.innerHTML = `${genBox("读前的问题和关键词")}${pred}${nextBtn(1, "开始精读 →")}`; }
    else body.innerHTML = `<div class="st m-intro">${chk("intro")}<div>${X.mdHtml(sc.intro.zh)}</div>${sc.intro.q ? `<div class="m-q"><b>这一节要回答的问题</b> ${esc(sc.intro.q)}</div>` : ""}${src(sc.intro.quotes)}</div>
      ${sc.vocab.length ? `<div class="st">${chk("vocab")}<b>关键词</b> <span class="muted small">先认一下这些词，精读时它们会标出来（读音来自本机词典）</span>
        <div class="m-vocab">${sc.vocab.map((v, n) => `<div class="m-vrow"><span class="m-vja" lang="ja">${esc(v.ja)}</span><span class="m-vy">${HAS_KANJI.test(v.ja) ? esc(VY[n] || "") : ""}</span><span class="m-vzh">${esc(v.zh)}</span><span class="m-vnote">${esc(v.note)}</span>
          <span class="m-vbtn"><button class="mini" data-vsay="${n}">▶</button><button class="mini ${inBook(v.ja) ? "on" : ""}" data-vadd="${n}">${inBook(v.ja) ? "✓" : "＋生词"}</button><button class="mini" data-vgo="${v.i}">原文</button></span></div>`).join("")}</div></div>` : ""}
      ${pred}${nextBtn(1, "开始精读 →")}`;
    body.querySelector("#muPred").oninput = (e) => { R.pred = e.target.value; X.save(); };
    body.querySelectorAll("[data-vsay]").forEach((b) => (b.onclick = () => speak(sc.vocab[+b.dataset.vsay].ja)));
    body.querySelectorAll("[data-vgo]").forEach((b) => (b.onclick = () => goto(+b.dataset.vgo)));
    body.querySelectorAll("[data-vadd]").forEach((b) => (b.onclick = () => {
      const v = sc.vocab[+b.dataset.vadd];
      if (inBook(v.ja)) { delete H.coll("mrev")[wordKey(v.ja)]; X.save(); } else H.addRev("word", v.ja, { ja: v.ja, sf: v.ja, yomi: VY[+b.dataset.vadd] || "", zh: v.zh, note: v.note, ex: sent(v.i), src: `${bid}/${uid}`, title: U.title });
      b.classList.toggle("on", inBook(v.ja)); b.textContent = inBook(v.ja) ? "✓" : "＋生词";
    }));
  };

  // ② 精读：假名开关・显示思路・连读・点词・点句子
  const stage1 = (body) => {
    const furi = X.pref.get("mFuri", "all"), road = X.pref.get("mRoad", true);
    body.innerHTML = `<div class="m-rdbar">
        <span class="m-seg"><span class="muted small">假名</span>${FURI.map(([k, n]) => `<button data-furi="${k}" class="${k === furi ? "on" : ""}">${n}</button>`).join("")}</span>
        ${sc ? `<label class="m-tog"><input type="checkbox" id="muRoad" ${road ? "checked" : ""}> 显示思路</label>` : ""}
        <span class="sp"></span><button data-all>▶ 连读</button><button data-stop>■</button></div>
      <div class="muted small m-howread">点<b>词</b>看读音和意思（可加入生词本）；点<b>标点或助词</b>打开这一句的中文和语法拆解${sc ? "；<span class=\"m-hard-demo\">拆</span> = 学习包挑出的难句；<span class=\"m-core-demo\">黄底</span> = 核心句；<span class=\"m-kw\">下划线</span> = 关键词" : ""}。${TK ? "" : "<b>本机词典没载入，暂时没有假名和点词。</b>"}</div>
      ${sc ? "" : `<details class="card m-genmini"><summary>这一节还没有学习包（段落思路・难句・关键词要等它）</summary>${genBox("段落思路和难句标注")}</details>`}
      <div class="m-rd-text furi-${furi}${road && sc ? " road" : ""}" lang="ja" id="muT">${textHtml()}</div>
      ${pagesHtml()}
      <details class="card m-askai"><summary>问 AI（只按这一节原文回答）</summary><textarea class="st-in" id="muQ" placeholder="哪里没懂？"></textarea><div class="st-btns"><button data-qa>提问</button></div><div id="muA">${(R.qa || []).map((x) => `<div class="qa"><b>问</b> ${esc(x.q)}<div>${X.mdHtml(x.a)}</div></div>`).join("")}</div></details>
      ${nextBtn(2, "读完了，下一步：思维训练 →")}`;
    const T = body.querySelector("#muT");
    body.querySelectorAll("[data-furi]").forEach((b) => (b.onclick = () => {
      X.pref.set("mFuri", b.dataset.furi);
      body.querySelectorAll("[data-furi]").forEach((x) => x.classList.toggle("on", x === b));
      T.classList.remove("furi-all", "furi-mine", "furi-off"); T.classList.add(`furi-${b.dataset.furi}`);
    }));
    body.querySelector("#muRoad")?.addEventListener("change", (e) => { X.pref.set("mRoad", e.target.checked); T.classList.toggle("road", e.target.checked); });
    T.addEventListener("click", (e) => {
      const hb = e.target.closest("[data-hard]");
      if (hb) { e.stopPropagation(); return openSent(+hb.dataset.hard); }
      const w = e.target.closest(".w");
      if (w) return openWord(w);
      const s = e.target.closest(".m-s");
      if (s) openSent(+s.dataset.i, s);
    });
    body.querySelector("[data-all]").onclick = async () => {
      const tok = Date.now(); T.dataset.tok = tok;
      const all = [...T.querySelectorAll(".m-s")], sel = T.querySelector(".m-s.sel"), from = Math.max(0, all.indexOf(sel));
      for (const el of all.slice(from)) {
        if (T.dataset.tok != tok || !here()) break;
        el.classList.add("on"); el.scrollIntoView({ block: "nearest" });
        await speak(sent(+el.dataset.i)); el.classList.remove("on");
      }
      H.tick();
    };
    body.querySelector("[data-stop]").onclick = () => { T.dataset.tok = 0; stopSpeak(); };
    body.querySelector("[data-qa]").onclick = async (e) => {
      const q = X.$("#muQ").value.trim(); if (!q) return;
      e.target.disabled = true; e.target.textContent = "回答中…";
      try { const r = await H.api("/api/mishu/read-ask", { bid, uid, q, history: R.qa || [] }); (R.qa ||= []).push({ q, a: r.a }); H.tick(); X.save(); body.querySelector("#muA").innerHTML = R.qa.map((x) => `<div class="qa"><b>问</b> ${esc(x.q)}<div>${X.mdHtml(x.a)}</div></div>`).join(""); X.$("#muQ").value = ""; }
      catch (err) { X.toast(err.message, 3000); }
      e.target.disabled = false; e.target.textContent = "提问";
    };
    bindPages(body);
    if (TK) loadGloss();
  };

  // ③ 思维训练：抓主张 → 论证地图 → 思考题 → 用日语写要旨 → 回看预想
  const stage2 = (body) => {
    const lim = sumLimit(U.chars);
    const claimSet = new Set((sc?.claim?.quotes || []).flatMap((q) => Array.from({ length: q.i[1] - q.i[0] + 1 }, (_, k) => q.i[0] + k)));
    const claimHtml = () => {
      if (!sc) return "";
      const done = R.claim;
      return `<div class="st" id="muClaim"><b>1 抓主张</b> <span class="muted small">在原文里点出作者这一节最想说的那一句（只点一句），再对照</span>
        ${done ? `<div class="st-key"><b>${done.ok ? "✓ 找对了" : "✗ 不是这句"}</b>${done.pick != null ? `<div class="muted small">你点的：<span lang="ja">${esc(sent(done.pick))}</span></div>` : ""}
          <div><b>主张句</b></div>${qHtml(sc.claim.quotes)}<div>${esc(sc.claim.zh)}</div>${chk("claim")}<div class="st-btns"><button data-reclaim>重新选</button></div></div>`
        : `<details class="m-pick" open><summary class="small">原文（点句子选中）</summary><div class="m-pick-t" lang="ja">${U.paras.map((p) => p.k !== "p" ? "" : `<p>${U.sents.slice(p.s[0], p.s[1] + 1).map((s) => `<span class="m-ps" data-pick="${s.i}">${esc(s.t)}</span>`).join("")}</p>`).join("")}</div></details>
          <div class="st-btns"><button class="act" data-claim disabled>就是这句</button><span class="muted small" id="muPickN"></span></div>`}</div>`;
    };
    const mapHtml = () => {
      if (!sc) return "";
      const M = sc.map, rows = [["问题", M.q ? { zh: M.q, quotes: [] } : null, "q"], ["主张", M.claim, "c"], ...M.reasons.map((x, n) => [`理由 ${n + 1}`, x, "r"]), ...M.examples.map((x, n) => [`例证・根据 ${n + 1}`, x, "e"]), ...M.counter.map((x, n) => [`反论・限界 ${n + 1}`, x, "k"]), ["结论", M.concl, "c"]].filter(([, x]) => x);
      return `<div class="st"><b>2 论证地图</b> <span class="muted small">先自己说出每一格是什么，再点开对照（主动回想比看一遍记得牢）</span> <button class="mini" data-mapall>全部展开</button>${chk("map")}
        <div class="m-map">${rows.map(([n, x, c], k) => `<div class="m-mnode r-${c}"><div class="m-mlab">${n}</div><details class="m-mbody" ${k === 0 ? "open" : ""}><summary>点开</summary><div>${esc(x.zh)}</div>${src(x.quotes, "原文")}</details></div>`).join("")}</div></div>`;
    };
    const asksHtml = () => (sc?.asks || []).map((st, i) => {
      const a = R.ans[i], res = R.res[i];
      return `<div class="st m-ask" data-ask="${i}">${chk(`ask${i}`)}<div class="q"><b>${i + 3} 思考题</b>（${st.type === "counter" ? "反过来想" : "为什么"}）${esc(st.q)}</div>
        ${res ? `<div class="st-key"><b>${{ good: "✓ 答对了", partial: "△ 对了一部分", miss: "✗ 没答到" }[res] || ""}</b><div class="muted small">你的回答：${esc(a?.a || "")}</div>${a?.fb ? `<div>${esc(a.fb)}</div>` : ""}<div><b>参考答案</b> ${esc(st.a)}</div>${qHtml(st.quotes)}</div>`
          : `<textarea class="st-in" placeholder="用中文或日语写你的想法"></textarea><div class="st-btns"><button class="act" data-chk>提交（AI 对照原文点评）</button><button data-self>直接看答案</button></div>`}</div>`;
    }).join("");
    const sumHtml = () => {
      const S2 = R.sum, g = S2?.g;
      return `<div class="st" id="muSum"><b>${sc ? 3 + (sc.asks?.length || 0) : 1} 用日语写这一节的要旨</b> <span class="muted small">${lim} 字以内，である体。和考试的「要約」是同一个能力；批改只对照这一节原文</span>
        <textarea class="st-in" id="muSumT" lang="ja" rows="4" placeholder="この節で筆者は…">${esc(S2?.text || "")}</textarea>
        <div class="st-btns"><span class="m-cnt" id="muSumN"></span><button class="act" data-sum>提交（AI 对照原文批改）</button></div>
        ${g ? `<div class="st-key"><b>${{ good: "✓ 要点抓住了", part: "△ 抓到一部分", miss: "✗ 没抓到要点" }[g.verdict] || ""}</b>${g.over ? ` <span class="tc-warn">超过 ${lim} 字</span>` : ""}${g.copy ? ` <span class="tc-warn">照抄原文偏多</span>` : ""}
          <div>${esc(g.zh || "")}</div>
          ${(g.cover || []).length ? `<ul class="m-cover">${g.cover.map((c) => `<li class="${c.ok ? "ok" : "ng"}">${c.ok ? "✓" : "✗"} <span lang="ja">${esc(c.point)}</span> <span class="muted small">${esc(c.zh || "")}</span></li>`).join("")}</ul>` : ""}
          ${g.ref ? `<div><b>参考例</b>（一例，不是标准答案）<div lang="ja" class="ja-ref">${esc(g.ref)}</div>${g.refNote ? `<div class="muted small">${esc(g.refNote)}</div>` : ""}</div>` : ""}
          ${(g.rewrites || []).length ? `<div><b>日语表达</b>（已加入复习）${g.rewrites.map((r) => `<div class="small"><span lang="ja">${esc(r.quote)}</span> → <span lang="ja">${esc(r.better)}</span> <span class="muted">${esc(r.zh || "")}</span></div>`).join("")}</div>` : ""}</div>` : ""}</div>`;
    };
    const predHtml = () => R.pred ? `<div class="st"><b>回看：你读前猜的</b><div class="muted">${esc(R.pred)}</div>${sc?.claim?.zh ? `<div class="small">作者的主张：${esc(sc.claim.zh)}</div>` : ""}<div class="muted small">猜对、猜偏都正常；偏在哪里，就是这一节真正教你的东西。</div></div>` : "";
    body.innerHTML = `${sc ? "" : genBox("抓主张・论证地图・思考题")}${claimHtml()}${mapHtml()}${asksHtml()}${sumHtml()}${predHtml()}${nextBtn(3, "下一步：收获 →")}`;
    // 抓主张
    let pick = null;
    body.querySelectorAll("[data-pick]").forEach((el) => (el.onclick = () => {
      body.querySelectorAll(".m-ps.on").forEach((x) => x.classList.remove("on"));
      el.classList.add("on"); pick = +el.dataset.pick;
      body.querySelector("[data-claim]").disabled = false; body.querySelector("#muPickN").textContent = `第 ${pick} 句`;
    }));
    body.querySelector("[data-claim]")?.addEventListener("click", () => { R.claim = { pick, ok: claimSet.has(pick) }; H.tick(); X.save(); render(2); });
    body.querySelector("[data-reclaim]")?.addEventListener("click", () => { delete R.claim; X.save(); render(2); });
    body.querySelector("[data-mapall]")?.addEventListener("click", () => body.querySelectorAll(".m-mbody").forEach((d) => (d.open = true)));
    // 思考题
    body.querySelectorAll("[data-ask]").forEach((el) => {
      const i = +el.dataset.ask, st = sc.asks[i], ta = el.querySelector("textarea");
      const fin = (res, a) => {
        R.res[i] = res; R.ans[i] = { ...a, q: st.q, at: Date.now() };
        if (res !== "good") H.addRev("read", `${bid}/${uid}#${i}`, { q: st.q, a: st.a, ja: st.quotes?.[0]?.ja || "" });
        H.tick(); X.save(); render(2);
      };
      el.querySelector("[data-chk]")?.addEventListener("click", async (e) => {
        const v = ta.value.trim(); if (!v) return;
        e.target.disabled = true; e.target.textContent = "AI 对照原文中…";
        try { const g = await H.api("/api/mishu/read-check", { bid, uid, i, answer: v }); fin(g.level === "good" ? "good" : g.level === "part" ? "partial" : "miss", { a: v, fb: g.zh, tag: g.tag }); }
        catch (err) { e.target.disabled = false; e.target.textContent = "提交（AI 对照原文点评）"; X.toast(err.message, 3000); }
      });
      el.querySelector("[data-self]")?.addEventListener("click", () => {
        el.querySelector(".st-btns").outerHTML = `<div class="st-key"><b>参考答案</b> ${esc(st.a)}${qHtml(st.quotes)}</div><div class="st-btns"><button data-sg="good">我想对了</button><button data-sg="partial">对一部分</button><button data-sg="miss">没想到</button></div>`;
        el.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = () => fin(b.dataset.sg, { a: ta.value.trim(), self: true })));
      });
    });
    // 要旨
    const ta = body.querySelector("#muSumT"), cnt = () => { const n = nch(ta.value); body.querySelector("#muSumN").innerHTML = `<span class="${n > lim ? "tc-warn" : ""}">${n}</span> / ${lim} 字`; };
    ta.oninput = () => { (R.sum ||= {}).text = ta.value; cnt(); X.save(); }; cnt();
    body.querySelector("[data-sum]").onclick = async (e) => {
      const text = ta.value.trim(); if (!text) return;
      e.target.disabled = true; e.target.textContent = "AI 批改中（约 30 秒）…";
      try {
        const g = await H.api("/api/mishu/train-check", { level: 2, bid, uid, a: 0, b: NS - 1, text, limit: lim });
        R.sum = { text, g, at: Date.now() };
        (g.rewrites || []).forEach((r, k) => r.quote && r.better && H.addRev("rw", `rd-${bid}-${uid}-${k}`, { quote: r.quote, better: r.better, zh: r.zh || "" }));
        H.tick(); X.save(); render(2); X.$("#muSum")?.scrollIntoView({ block: "start" });
      } catch (err) { X.toast(err.message, 3000); e.target.disabled = false; e.target.textContent = "提交（AI 对照原文批改）"; }
    };
    linkLaws(body);
  };

  // ④ 收获：卡片（论点卡 / 方法卡）・可借用的表达・考过这个主题的真题
  const stage3 = (body) => {
    if (!sc) { body.innerHTML = genBox("卡片・表达・相关真题"); return; }
    const base = sc.card || {}, mine = D.card || {}, method = base.type === "method";
    const F = method ? [["name", "方法名（日语）", 1, true], ["rule", "要点", 2], ["why", "为什么这样做", 2], ["how", "步骤（一行一步）", 3], ["pitfall", "常见错误", 2], ["mine", "我自己的例子 / 体会", 3]]
      : [["topic", "论点（日语）", 1, true], ["thesisA", "A 立场与理由", 3], ["thesisB", "B 批判・对立立场", 3], ["balancePoint", "分岐点", 2], ["sampleJa", "小论文可用的一句（である体）", 2, true], ["mine", "我自己的看法 / 例子", 3]];
    const val = (k) => { const v = mine[k] ?? base[k] ?? ""; return Array.isArray(v) ? v.join("\n") : v; };
    const exprIn = (x) => H.coll("mrev")[`m:r:expr:${bid}/${uid}#${sc.expr.indexOf(x)}`];
    body.innerHTML = `<div class="st">${chk("card")}<b>${method ? "方法卡" : "论点卡"}</b> <span class="muted small">${method ? "这一节教的是方法：记下规则、理由和步骤，写小论文时照着用" : "这一节讲的是论点：正反两边和分岐点，小论文・面接里能直接调出来"}。AI 按原文写的草稿，改成自己的话再保存</span>
        ${src(base.quotes)}
        <div class="m-card-f">${F.map(([k, n, rows, ja]) => `<label>${n}<textarea data-f="${k}" rows="${rows}" ${ja ? 'lang="ja"' : ""}>${esc(val(k))}</textarea></label>`).join("")}</div>
        ${!method && base.relatedLaws?.length ? `<div class="muted small m-laws">原文提到的法令（点条文看原文）：${esc(base.relatedLaws.join("、"))}</div>` : ""}
        <div id="muTop" class="m-topics"><span class="muted small">既修站的相关论点：查找中…</span></div></div>
      ${sc.expr.length ? `<div class="st">${chk("expr")}<b>可以借用的表达</b> <span class="muted small">原文里的学术说法，写小论文时换上自己的内容就能用</span>
        <div class="m-expr">${sc.expr.map((x, n) => { const s = sent(x.i), p = s.indexOf(x.ja); return `<div class="m-xrow"><div class="m-xpat" lang="ja">${esc(x.pat)}</div><div>${esc(x.zh)}</div>
          <div class="ja-ref small" lang="ja" data-say>${p >= 0 ? `${esc(s.slice(0, p))}<mark>${esc(x.ja)}</mark>${esc(s.slice(p + x.ja.length))}` : esc(s)}</div>
          <button class="mini ${exprIn(x) ? "on" : ""}" data-xadd="${n}">${exprIn(x) ? "✓ 在表达本里" : "＋ 表达本"}</button></div>`; }).join("")}</div></div>` : ""}
      <div class="st" id="muRel"><b>考过这个主题的真题</b> <span class="muted small">用本节关键词在已导入的各校真题（问题册子＋出题趣旨）里检索，按命中次数排</span><div class="muted small">检索中…</div></div>
      <div class="st-btns"><button class="act" data-save>保存卡片，完成这一节</button>${D.card ? `<span class="muted small">上次保存：${new Date(D.card.t).toLocaleString()}</span>` : ""}${R.done ? `<span class="tc-ok">✓ ${R.done} 读完</span>` : ""}</div>`;
    body.querySelectorAll("[data-xadd]").forEach((b) => (b.onclick = () => {
      const n = +b.dataset.xadd, x = sc.expr[n], k = `m:r:expr:${bid}/${uid}#${n}`;
      if (H.coll("mrev")[k]) { delete H.coll("mrev")[k]; X.save(); } else H.addRev("expr", `${bid}/${uid}#${n}`, { ja: x.ja, pat: x.pat, zh: x.zh, ex: sent(x.i), title: U.title });
      b.classList.toggle("on", !!H.coll("mrev")[k]); b.textContent = H.coll("mrev")[k] ? "✓ 在表达本里" : "＋ 表达本";
    }));
    linkLaws(body.querySelector(".m-laws"));
    // 既修站论点网：本节原文里字面出现的论点名（不用 AI），勾上的挂到卡片上，论点页会反过来显示这张卡
    H.api(`/api/mishu/topics/${bid}/${uid}`).then((r) => {
      const el = X.$("#muTop"); if (!el) return;
      const on = new Set(mine.topics || []), xs = r.items || [];
      el.innerHTML = xs.length ? `<div class="muted small">既修站的相关论点（本节原文里出现了这些词；勾上的会挂到卡片上，在论点页也能看到这张卡）</div>
        ${xs.map((t) => `<label class="m-tchip"><input type="checkbox" data-top="${t.id}" ${on.has(t.id) ? "checked" : ""}><a href="#/t/${t.id}" title="命中：${esc(t.terms.join("・"))}">${esc(t.name)}</a><span class="muted">${esc(t.terms.join("・"))}</span></label>`).join("")}`
        : `<span class="muted small">本节原文里没有出现既修站论点的名称。</span>`;
    }).catch(() => { const el = X.$("#muTop"); if (el) el.remove(); });
    H.api(`/api/mishu/related/${bid}/${uid}`).then((r) => {
      const el = X.$("#muRel"); if (!el) return;
      el.querySelector(".muted.small:last-child").outerHTML = r.items?.length
        ? `<div class="m-rel">${r.items.map((x) => `<a class="m-relrow" href="#/m/essay/${x.eid}"><span>${esc(x.title)}${x.masked ? ` <span class="muted small">（课题文未公开）</span>` : ""}</span><span class="muted small">${x.hits.map(([t, a, b]) => `${esc(t)}×${a + b}`).join("　")}</span></a>`).join("")}</div><div class="muted small">只是关键词碰上，不代表出题人以这本书为依据；点进去看题目原文判断。</div>`
        : `<div class="muted small">已导入的真题里没找到含 2 个以上本节关键词的题。</div>`;
    }).catch(() => {});
    body.querySelector("[data-save]").onclick = async (e) => {
      const card = { type: method ? "method" : "arg", relatedLaws: base.relatedLaws || [], topics: [...body.querySelectorAll("[data-top]:checked")].map((x) => x.dataset.top) };
      body.querySelectorAll("[data-f]").forEach((t) => (card[t.dataset.f] = t.dataset.f === "how" ? t.value.split("\n").map((x) => x.trim()).filter(Boolean) : t.value.trim()));
      e.target.disabled = true;
      try {
        await H.api(`/api/mishu/card/${bid}/${uid}`, card, "PUT");
        if (method) H.addRev("mcard", `${bid}/${uid}`, { name: card.name, rule: card.rule, why: card.why, how: card.how, pitfall: card.pitfall, title: U.title });
        else H.addRev("card", `${bid}/${uid}`, { topic: card.topic, thesisA: card.thesisA, thesisB: card.thesisB, balancePoint: card.balancePoint, sampleJa: card.sampleJa });
        const first = !R.done;
        R.done = X.today();
        H.tick("read", first ? 1 : 0);
        X.toast("已保存，这一节完成 ✓");
        e.target.closest(".st-btns").innerHTML = `${fromGo ? `<a class="act" href="#/m/go">继续今天 →</a>` : ""}${next ? `<a class="act" href="#/m/read/${bid}/${next.uid}">下一节 →</a>` : ""}<a class="link" href="#/m/read/${bid}">回目录</a>`;
      } catch (err) { e.target.disabled = false; X.toast(err.message, 3000); }
    };
  };

  render(Math.min(3, +X.pref.get(stageKey, 0) || 0));
}
