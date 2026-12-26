// 日文阅读辅助：给页面上任意一段日文加假名、点词看读音和意思、点句子看中文和成分拆解。
// 既修（规范句・日文笔记・○×・参考日语・老师原话・条文）和未修读写阶梯都用这一套；未修・教养精读另有按节缓存的版本，成分拆解的画法共用 sxHtml。
// 读音：本机词典 + 讲义脚本里已核对的术语读音（/api/ja/ruby，不用 AI）。释义：先用讲义脚本的术语表，没有再按这一段的语境让 AI 给（/api/ja/gloss，按需、有缓存）。
// 朗读时一律用 jaText(el) 取文字（去掉假名），不要直接用 textContent，不然会把假名也读出来。
// 要开着本地服务；没开时原文照常显示，只是没有假名和点词。
import { ENV, apiUrl } from "./store.js?v=af7f415c75";
import { speak } from "./speak.js?v=af7f415c75";

let X;
export const FURI = [["all", "全部"], ["mine", "只标复习词"], ["off", "关"]];
const HAS_KANJI = /[㐀-鿿豈-﫿々]/;
export const furi = () => X.pref.get("mFuri", "all");
export function setFuri(v) { X.pref.set("mFuri", v); document.documentElement.dataset.furi = v; }
export const furiBar = () => `<span class="m-seg jt-seg"><span class="muted small">假名</span>${FURI.map(([k, n]) => `<button data-jfuri="${k}" class="${furi() === k ? "on" : ""}">${n}</button>`).join("")}</span>`;

export function initJa(ctx) {
  X = ctx;
  document.documentElement.dataset.furi = furi();
  // 一个监听管全站：点词（先于「点一句朗读」）；链接・按钮里的词照旧走链接
  document.addEventListener("click", (e) => {
    const fb = e.target.closest?.("[data-jfuri]");
    if (fb) { setFuri(fb.dataset.jfuri); document.querySelectorAll("[data-jfuri]").forEach((b) => b.classList.toggle("on", b.dataset.jfuri === fb.dataset.jfuri)); return; }
    const w = e.target.closest?.(".jt .w");
    if (!w || e.target.closest("a, button, .lawref")) return;
    e.preventDefault(); e.stopPropagation();
    openWord(w);
  }, true);
  document.addEventListener("mousedown", (e) => { if (pop && !pop.contains(e.target) && !e.target.closest?.(".jt .w")) closePop(); });
  window.addEventListener("scroll", () => { if (pop && Math.abs(scrollY - popY) > 60) closePop(); }, { passive: true }); // 手机上手指轻微滑动不关
  window.addEventListener("hashchange", closePop);
}

// 元素里的日文原文：去掉假名和时间点按钮
export function jaText(el) {
  if (!el) return "";
  if (!el.querySelector?.("rt, .tlink, .jt-x")) return el.textContent;
  const c = el.cloneNode(true);
  c.querySelectorAll("rt, rp, .tlink, .jt-x").forEach((x) => x.remove());
  return c.textContent;
}
async function post(p, body) {
  const r = await fetch(apiUrl(p), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.error || `HTTP ${r.status}`);
  return d;
}
const rubyHtml = (sf, rb) => {
  if (!rb) return X.esc(sf);
  let o = "", p = 0;
  for (const [a, b, r] of rb) { o += X.esc(sf.slice(p, a)) + `<ruby>${X.esc(sf.slice(a, b))}<rt>${X.esc(r)}</rt></ruby>`; p = b; }
  return o + X.esc(sf.slice(p));
};

// ---------- 加假名 ----------
const memo = new Map();       // 段落文字 → 分词结果（页面重画时不用再问服务器）
const info = new WeakMap();   // 段落元素 → {G, i}；G = 一起处理的一组段落（释义按组生成）
const TERMS = {};             // 术语 → {yomi, zh}（出现过的）
// els：叶子段落（li・p・span[lang=ja]…）。opt：{title, book}；book = {has(词), toggle(词条)}，决定「＋复习」存到哪里
export async function dress(els, opt = {}) {
  els = [...els].filter((el) => el && !info.has(el) && el.textContent.trim());
  if (!els.length || ENV.api == null) return false;
  const G = { ...opt, sents: [], gl: null, st: "" };
  const parts = els.map((el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.parentElement.closest("button, textarea, rt, .jt-x") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    const nodes = []; let off = 0;
    while (w.nextNode()) { const n = w.currentNode; nodes.push([n, off, off + n.data.length]); off += n.data.length; }
    return { el, nodes, text: nodes.map(([n]) => n.data).join("") };
  }).filter((x) => /[ぁ-んァ-ヶ㐀-鿿]/.test(x.text));
  if (!parts.length) return false;
  G.sents = parts.map((x) => x.text);
  parts.forEach((x, i) => info.set(x.el, { G, i }));
  const need = [...new Set(G.sents.filter((t) => !memo.has(t)))];
  if (need.length) {
    try {
      const r = await post("/api/ja/ruby", { sents: need });
      need.forEach((t, i) => memo.set(t, r.sents[i])); Object.assign(TERMS, r.terms || {});
    } catch { parts.forEach((x) => info.delete(x.el)); return false; }
  }
  parts.forEach((x) => paint(x, memo.get(x.text), opt.book));
  return true;
}
function paint({ el, nodes }, toks, book) {
  if (!toks || !el.isConnected) return;
  let off = 0; const T = toks.map(([sf, rb, base, yomi]) => { const a = off; off += sf.length; return { sf, rb, base, yomi, a, b: off }; });
  let k = 0;
  for (const [n, s, e] of nodes) {
    let h = "";
    while (k < T.length && T[k].b <= s) k++;
    for (let j = k; j < T.length && T[j].a < e; j++) {
      const t = T[j];
      // 一个词被加粗・链接切开时，只照原样显示，不加假名
      if (t.a < s || t.b > e) { h += X.esc(t.sf.slice(Math.max(0, s - t.a), Math.min(t.sf.length, e - t.a))); continue; }
      const r = rubyHtml(t.sf, t.rb);
      h += t.base ? `<span class="w${book?.has(t.base) ? " mine" : ""}" data-b="${X.esc(t.base)}" data-y="${X.esc(t.yomi)}" data-o="${t.a}">${r}</span>` : r;
    }
    const span = document.createElement("span"); span.innerHTML = h; n.replaceWith(...span.childNodes);
  }
  el.classList.add("jt");
}

// ---------- 点词 ----------
let pop = null, cur = null, popY = 0;
function closePop() { pop?.remove(); pop = null; }
const blockOf = (w) => { for (let e = w; e; e = e.parentElement) if (info.has(e)) return e; return null; };
// 段落里这个位置所在的一句（按句号切）
function sentAt(text, o) {
  let a = 0, depth = 0; const out = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if ("「『（(〔【".includes(c)) depth++; else if ("」』）)〕】".includes(c)) depth = Math.max(0, depth - 1);
    if ("。！？\n".includes(c) && !depth) { out.push([a, i + 1]); a = i + 1; }
  }
  if (a < text.length) out.push([a, text.length]);
  const S = out.map(([x, y]) => text.slice(x, y).trim()).filter(Boolean);
  const [x, y] = out.find(([p, q]) => o >= p && o < q) || out[0] || [0, text.length];
  return { list: S, i: Math.max(0, S.indexOf(text.slice(x, y).trim())), t: text.slice(x, y).trim() };
}
function popHtml() {
  const { b, y, sf, G } = cur, { esc } = X, t = TERMS[sf] || TERMS[b], g = G.gl?.[b] || G.gl?.[sf], mine = G.book?.has(b);
  const mean = `${t ? `<div class="m-pop-kw"><b>讲义术语</b> ${esc(t.zh)}</div>` : ""}${g ? `<div class="m-pop-zh">${esc(g.zh)}</div>${g.note ? `<div class="small">${esc(g.note)}</div>` : ""}`
    : t ? "" : G.st === "ready" ? `<div class="muted small">没有这个词的释义（多半是基础词或专有名词）</div>`
    : G.st.startsWith("error") ? `<div class="muted small">释义没生成出来：${esc(G.st.slice(6))}</div>` : `<div class="muted small">按这一段的语境查意思中（第一次约半分钟，之后秒开）…</div>`}`;
  return `<div class="m-pop-h"><span class="m-pop-w" lang="ja">${esc(sf)}</span><span class="m-pop-y">${HAS_KANJI.test(sf) ? esc(t?.yomi || y || "") : ""}</span>${b !== sf ? `<span class="muted small">辞书形 <span lang="ja">${esc(b)}</span></span>` : ""}</div>${mean}
    <div class="st-btns"><button data-jw="say">▶ 读</button>${G.book ? `<button data-jw="add" class="${mine ? "on" : "act"}">${mine ? "✓ 在复习里" : "＋ 加入复习"}</button>` : ""}<button data-jw="sent">这一句：中文・拆解</button></div>
    <div class="muted small">读音来自本机词典和讲义术语表${g ? "；意思是 AI 按这一段的语境给的" : ""}。</div>`;
}
function refresh() {
  if (!pop) return;
  pop.innerHTML = popHtml();
  const { b, y, sf, G, el, S } = cur;
  pop.querySelector('[data-jw="say"]').onclick = () => speak(sf, { rate: 0.8 });
  pop.querySelector('[data-jw="add"]')?.addEventListener("click", () => {
    const t = TERMS[sf] || TERMS[b], g = G.gl?.[b];
    G.book.toggle({ ja: b, yomi: t?.yomi || (b === sf ? y : ""), zh: t?.zh || g?.zh || "", note: g?.note || "", ex: S.t });
    document.querySelectorAll(`.jt .w[data-b="${CSS.escape(b)}"]`).forEach((x) => x.classList.toggle("mine", G.book.has(b)));
    refresh();
  });
  pop.querySelector('[data-jw="sent"]').onclick = () => { closePop(); openSent(el, S, G); };
}
function openWord(w) {
  closePop();
  const el = blockOf(w); if (!el) return;
  const { G, i } = info.get(el), sf = jaText(w);
  popY = scrollY;
  cur = { b: w.dataset.b, y: w.dataset.y, sf, G, el, S: sentAt(G.sents[i], +w.dataset.o) };
  pop = document.createElement("div"); pop.className = "m-pop"; document.body.appendChild(pop);
  refresh();
  const r = w.getBoundingClientRect(), pw = Math.min(340, innerWidth - 16);
  pop.style.width = pw + "px"; pop.style.left = Math.max(8, Math.min(innerWidth - pw - 8, r.left)) + "px";
  const h = pop.getBoundingClientRect().height, below = r.bottom + 6;
  pop.style.top = (below + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : below) + "px";
  if (!(TERMS[sf] || TERMS[cur.b])) loadGloss(G);
}
async function loadGloss(G) {
  if (G.gl || G.st === "building") return;
  G.st = "building"; refresh();
  for (let n = 0; n < 40; n++) {
    try {
      const g = await post("/api/ja/gloss", { title: G.title || "", sents: G.sents });
      if (g.status === "ready") { G.gl = g.words || {}; G.st = "ready"; return refresh(); }
      if (g.status === "error") { G.st = "error:" + (g.error || ""); return refresh(); }
    } catch (e) { G.st = "error:" + e.message; return refresh(); }
    await new Promise((r) => setTimeout(r, 4000));
  }
  G.st = "error:等太久了，再点一次"; refresh();
}

// ---------- 一句：中文 + 成分拆解 ----------
const ROLE_CLS = { 主题: "subj", 主语: "subj", 谓语: "pred", 宾语: "obj", 补语: "obj", 定语: "attr", 状语: "adv", 接续: "oth", 插入: "oth", 引用: "oth" };
export function sxHtml(a) {
  if (!a) return "";
  const { esc } = X, parts = a.parts || [], core = new Set(a.core || []);
  return `<div class="m-sx">
    <div class="m-sx-zh"><b>中文</b> ${esc(a.zh)}</div>
    ${parts.length ? `<div class="m-sx-h">成分拆解 <span class="muted small">（颜色：<i class="r-subj">主语/主题</i> <i class="r-pred">谓语</i> <i class="r-obj">宾语/补语</i> <i class="r-attr">定语</i> <i class="r-adv">状语</i> <i class="r-oth">接续/插入/引用</i>；粗框 = 主干；→n = 修饰第 n 段）</span></div>
      <div class="m-sx-parts" lang="ja">${parts.map((p, n) => `<span class="m-sx-p r-${ROLE_CLS[p.r] || "oth"}${core.has(n) ? " core" : ""}"><b>${n + 1} ${esc(p.r)}${p.to != null ? ` →${p.to + 1}` : ""}</b><span class="t">${esc(p.t)}</span><small>${esc(p.zh)}</small></span>`).join("")}</div>
      ${core.size ? `<div class="m-sx-core"><b>主干</b> <span lang="ja">${[...core].sort((x, y) => x - y).map((n) => esc(parts[n]?.t || "")).join(" … ")}</span></div>` : ""}`
      : a.noParts ? `<div class="muted small">这一句的成分拆解没对上原文（程序核对不通过），只给中文和语法点。</div>` : ""}
    ${a.gram?.length ? `<div class="m-sx-h">语法・表达</div><ul class="m-sx-g">${a.gram.map((g) => `<li><b lang="ja">${esc(g.pat)}</b> <span class="muted small" lang="ja">（原句：${esc(g.t)}）</span> ${esc(g.zh)}</li>`).join("")}</ul>` : ""}
    <div class="muted small">AI 讲解，成分由程序核对与原句一字不差。</div></div>`;
}
// 一句的中文和拆解（读写阶梯 L0 用）：list = 这一段的全部句子，i = 第几句
export const sentX = (title, list, i) => post("/api/ja/sent", { title, sents: list, i });
function openSent(host, S, G) {
  document.querySelectorAll(".jt-sx").forEach((x) => x.remove());
  const box = document.createElement("div"); box.className = "m-sxbox jt-sx jt-x";
  box.innerHTML = `<div class="m-sx-top"><span lang="ja" class="small">${X.esc(S.t)}</span><span class="sp"></span><button data-a="say">▶ 慢读</button><button data-a="x">✕</button></div><div class="m-sx-body"><div class="muted small">AI 拆解中（第一次约 20–40 秒，之后秒开）…</div></div>`;
  // li・td 里放在里面，其他放在后面（保持合法的 HTML 结构）
  if (/^(LI|TD|TH|SPAN)$/.test(host.tagName)) host.append(box); else host.after(box);
  box.addEventListener("click", (e) => { e.stopPropagation(); const a = e.target.closest("[data-a]")?.dataset.a; if (a === "say") speak(S.t, { rate: 0.75 }); if (a === "x") box.remove(); });
  const body = box.querySelector(".m-sx-body");
  post("/api/ja/sent", { title: G.title || "", sents: S.list, i: S.i }).then((r) => { body.innerHTML = sxHtml(r); })
    .catch((e) => { body.innerHTML = `<div class="muted small">没拆出来：${X.esc(e.message)}</div>`; });
}
