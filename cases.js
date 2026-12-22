// 判例索引：按「科目 → 讲次（论点）」分类，可按裁判所级别・学习进度筛选，按讲次或年代排列。
// 数据：loadCasesIndex()（data/index/cases.json：每讲字幕里讲到的判例 {name, court, point, t, id}）。
// 同名判例合并成一件，列出讲到它的所有讲次。裁判所级别、年份只从 court 字段解析，解析不出就算「未注明」「年代不明」，不推测。
// 路由：#/cases/<科目id|all>/<搜索词>
import { SUBJECTS, LECTURE_BY_ID, SUBJECT_BY_ID, LECTURES } from "./toc.js?v=cd7ec33418";
import { linkLaws, SUBJECT_LAW } from "./laws.js?v=cd7ec33418";
import { loadCasesIndex, loadRank } from "./store.js?v=cd7ec33418";
import { lecBadges } from "./rank.js?v=cd7ec33418";

let X;
export const initCases = (ctx) => (X = ctx);

// 裁判所级别（顺序 = 筛选条的顺序）
const LV = [["grand", "大法廷"], ["sup", "最高裁"], ["dai", "大審院"], ["low", "下級審"], ["none", "未注明"]];
const LV_NAME = Object.fromEntries(LV);
const TIP = { grand: "最高裁大法廷（最大判・最大決）", sup: "最高裁小法廷（最判・最決）", dai: "战前的大審院（大判・大決）", low: "高裁・地裁等下级审", none: "讲课时没说是哪个法院" };
export function courtLevel(c = "") {
  if (/大法廷|最大[判決]/.test(c)) return "grand";
  if (/最[判決]|最高裁|最[一二三]小/.test(c)) return "sup";
  if (/大審院|大[判決]|大連[判決]/.test(c)) return "dai";
  if (/(高|地|簡|家)(裁|等裁判所)?[^最]{0,6}?[判決審]|下級審|裁判例/.test(c)) return "low";
  return "none";
}
const ERA = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 };
export function courtYear(c = "") {
  const m = c.match(/(明治|大正|昭和|平成|令和)\s*(\d+|元)\s*年/);
  return m ? ERA[m[1]] + (m[2] === "元" ? 1 : +m[2]) : null;
}
const eraOf = (y) => (y == null ? "年代不明" : y > 2018 ? "令和" : y > 1988 ? "平成" : y > 1945 ? "昭和（战后）" : y > 1925 ? "昭和（战前）" : y > 1911 ? "大正" : "明治");
const ERA_ORDER = ["明治", "大正", "昭和（战前）", "昭和（战后）", "平成", "令和", "年代不明"];
const LEC_ORDER = new Map(LECTURES.map((l, i) => [l.id, i]));

let items = null; // 合并后的判例（整个会话只算一次）
function build(all) {
  const by = new Map();
  for (const c of all) {
    if (!LECTURE_BY_ID[c.id]) continue;
    const k = c.name.replace(/\s/g, "");
    let it = by.get(k);
    if (!it) by.set(k, (it = { name: c.name, court: c.court, point: c.point, refs: [] }));
    else if (courtLevel(it.court) === "none" && courtLevel(c.court) !== "none") it.court = c.court; // 有一处说清了法院就用那一处
    if (!it.refs.some((r) => r.id === c.id)) it.refs.push({ id: c.id, t: c.t });
  }
  for (const it of by.values()) {
    it.refs.sort((a, b) => LEC_ORDER.get(a.id) - LEC_ORDER.get(b.id));
    it.lv = courtLevel(it.court); it.year = courtYear(it.court);
    it.subj = new Set(it.refs.map((r) => LECTURE_BY_ID[r.id].subject));
    it.text = `${it.name}${it.court}${it.point}`;
  }
  return [...by.values()];
}

export async function viewCases(subj0, q0) {
  const { app, esc, $, mdHtml, pref, fmt } = X;
  const S = X.state();
  const f = { s: "kenpo", lv: [], prog: "all", sort: "lec", ...pref.get("cases.f", {}) };
  if (subj0 && (subj0 === "all" || SUBJECT_BY_ID[subj0])) f.s = subj0;
  const save = () => pref.set("cases.f", { s: f.s, lv: f.lv, prog: f.prog, sort: f.sort });
  app.innerHTML = `<div class="cs-page">
    <div class="toc-head"><a class="link" href="#/">← 科目</a><h1>判例</h1><span class="muted small" id="cn"></span></div>
    <div class="cs-subj" id="csSubj"></div>
    <div class="cs-bar">
      <input id="cq" type="search" value="${esc(q0 ? decodeURIComponent(q0) : "")}" placeholder="找判例：事件名、法院、关键词">
      <span class="cs-f"><span class="muted small">法院</span><span id="csLv"></span></span>
      <span class="cs-f"><span class="muted small">讲次</span><span class="seg2" id="csProg"><button data-v="all">全部</button><button data-v="seen" title="学完或看过一部分的讲次">看过的</button><button data-v="unseen">没看过的</button></span></span>
      <span class="cs-f"><span class="muted small">排列</span><span class="seg2" id="csSort"><button data-v="lec">按讲次</button><button data-v="year">按年代</button></span></span>
      <button class="cs-open" id="csOpen">全部展开</button>
    </div>
    <div class="cs-grid"><nav class="cs-side" id="csSide"></nav><div class="cs-main" id="clist"><div class="empty">读取中…</div></div></div>
  </div>`;
  if (!items) {
    try { items = build(await loadCasesIndex()); }
    catch (e) { $("#clist").innerHTML = `<div class="empty">${esc(e.message)}　<a class="link" href="#/sync">去填写令牌</a></div>`; return; }
  }
  let RL = {};
  const seen = (id) => { const r = S.lectures[id]; return !!(r?.done || r?.pos > 60); };
  const inSubj = (it) => f.s === "all" || it.subj.has(f.s);
  const refsIn = (it) => (f.s === "all" ? it.refs : it.refs.filter((r) => LECTURE_BY_ID[r.id].subject === f.s));
  const passQ = (it, q) => !q || it.text.includes(q);
  const passLv = (it) => !f.lv.length || f.lv.includes(it.lv);
  const passProg = (it) => f.prog === "all" || refsIn(it).some((r) => seen(r.id)) === (f.prog === "seen");
  const hl = (s, q) => (q ? esc(s).split(esc(q)).join(`<mark>${esc(q)}</mark>`) : esc(s));
  let opened = false;

  const row = (it, q) => {
    const rs = refsIn(it), other = it.refs.length - rs.length;
    const sub = LECTURE_BY_ID[rs[0].id].subject;
    return `<details class="cs-i"${opened ? " open" : ""}><summary>
        <span class="cs-lv lv-${it.lv}" title="${TIP[it.lv]}">${LV_NAME[it.lv]}</span>
        <b class="cs-nm">${hl(it.name, q)}</b>
        ${it.lv !== "none" ? `<span class="cs-ct">${esc(it.court)}</span>` : ""}
        <span class="cs-refs">${rs.map((r) => { const l = LECTURE_BY_ID[r.id]; return `<a class="link" href="#/l/${r.id}/${r.t ?? ""}/cases" title="${esc(l.title)}">${f.s === "all" ? SUBJECT_BY_ID[l.subject].title + " " : ""}第${l.n}講${r.t != null ? " " + fmt(r.t) : ""}</a>`; }).join("")}${other ? `<span class="muted small" title="${it.refs.filter((r) => !rs.includes(r)).map((r) => SUBJECT_BY_ID[LECTURE_BY_ID[r.id].subject].title + "第" + LECTURE_BY_ID[r.id].n + "講").join("、")}">+其他科目 ${other}</span>` : ""}</span>
      </summary><div class="md ja" data-subj="${sub}">${mdHtml(it.point)}</div></details>`;
  };

  const draw = () => {
    const q = $("#cq").value.trim();
    // 各筛选条上的数字：只去掉自己这一项条件时的件数
    const base = items.filter((it) => passQ(it, q));
    const subjCount = (s) => base.filter((it) => (s === "all" || it.subj.has(s)) && passLv(it) && passProg(it)).length;
    $("#csSubj").innerHTML = [["all", "全部科目"], ...SUBJECTS.map((s) => [s.id, s.title])].map(([k, t]) => {
      const n = subjCount(k); return `<button data-s="${k}" class="${f.s === k ? "on" : ""}" ${n || f.s === k ? "" : "disabled"}>${t}<i>${n}</i></button>`;
    }).join("");
    const lvBase = base.filter((it) => inSubj(it) && passProg(it));
    $("#csLv").innerHTML = LV.map(([k, t]) => { const n = lvBase.filter((it) => it.lv === k).length;
      return `<button class="cs-chip lv-${k} ${f.lv.includes(k) ? "on" : ""} ${n ? "" : "zero"}" data-lv="${k}" title="${TIP[k]}">${t}<i>${n}</i></button>`; }).join("");
    $("#csProg").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === f.prog));
    $("#csSort").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === f.sort));

    const hit = lvBase.filter(passLv);
    $("#cn").textContent = `${hit.length} 件${f.s === "all" ? "" : `（${SUBJECT_BY_ID[f.s].title}）`}`;
    // 分组：按讲次 = 每件放在本科目里第一次讲到它的那一讲；按年代 = 元号时期
    const groups = new Map();
    if (f.sort === "year") {
      const sorted = [...hit].sort((a, b) => (a.year ?? 1e4) - (b.year ?? 1e4) || LEC_ORDER.get(refsIn(a)[0].id) - LEC_ORDER.get(refsIn(b)[0].id));
      for (const it of sorted) { const k = eraOf(it.year); (groups.get(k) || groups.set(k, []).get(k)).push(it); }
    } else {
      const sorted = [...hit].sort((a, b) => LEC_ORDER.get(refsIn(a)[0].id) - LEC_ORDER.get(refsIn(b)[0].id) || (refsIn(a)[0].t ?? 0) - (refsIn(b)[0].t ?? 0));
      for (const it of sorted) { const k = refsIn(it)[0].id; (groups.get(k) || groups.set(k, []).get(k)).push(it); }
    }
    const keys = f.sort === "year" ? ERA_ORDER.filter((k) => groups.has(k)) : [...groups.keys()];
    const gid = (k) => `cg-${f.sort === "year" ? ERA_ORDER.indexOf(k) : k}`;
    const head = (k) => {
      if (f.sort === "year") return `<span class="cs-gt">${k}</span>`;
      const l = LECTURE_BY_ID[k], r = S.lectures[k];
      return `<span class="cs-gn">${f.s === "all" ? SUBJECT_BY_ID[l.subject].title + " " : ""}第${l.n}講</span><a class="cs-gt" href="#/l/${k}">${esc(l.title)}</a>
        ${r?.done ? `<span class="ls done" title="学完了">✓</span>` : seen(k) ? `<span class="ls part" title="看过一部分">看过</span>` : ""}<span class="rks">${lecBadges(RL[k])}</span>`;
    };
    $("#clist").innerHTML = keys.map((k) => `<section class="cs-g" id="${gid(k)}"><h3>${head(k)}<span class="cs-gc">${groups.get(k).length} 件</span></h3>
        ${groups.get(k).map((it) => row(it, q)).join("")}</section>`).join("")
      || `<div class="empty">没有符合的判例。${f.s !== "all" && q && subjCount("all") ? `<a class="link" href="javascript:void 0" data-s="all">在全部科目里找（${subjCount("all")} 件）</a>` : ""}${f.lv.length || f.prog !== "all" ? `<a class="link" href="javascript:void 0" data-reset>清除筛选</a>` : ""}</div>`;
    // 左栏目录：点一下跳到那一组
    $("#csSide").innerHTML = keys.length > 1 ? `<div class="cs-side-h">${f.sort === "year" ? "年代" : "论点（讲次）"}</div>` + keys.map((k) => {
      const t = f.sort === "year" ? k : `<span class="n">${LECTURE_BY_ID[k].n}</span>${esc(LECTURE_BY_ID[k].title)}`;
      return `<a href="javascript:void 0" data-go="${gid(k)}" class="${f.sort !== "year" && S.lectures[k]?.done ? "done" : ""}">${t}<i>${groups.get(k).length}</i></a>`;
    }).join("") : "";
    if (opened) $("#clist").querySelectorAll(".cs-i .md").forEach(link);
    $("#csOpen").textContent = opened ? "全部收起" : "全部展开";
  };
  // 展开时才把条文号变成链接（2000 多件一次全做太慢）
  const link = (el) => { if (el.dataset.ok) return; el.dataset.ok = 1; linkLaws(el, SUBJECT_LAW[el.dataset.subj]); };
  $("#clist").addEventListener("toggle", (e) => { if (e.target.open) { const m = e.target.querySelector(".md"); if (m) link(m); } }, true);

  let tm;
  $("#cq").oninput = () => { clearTimeout(tm); tm = setTimeout(draw, 120); };
  app.querySelector(".cs-page").addEventListener("click", (e) => {
    const b = e.target.closest("[data-s], [data-lv], #csProg button, #csSort button, #csOpen, [data-go], [data-reset]");
    if (!b) return;
    if (b.dataset.go) { document.getElementById(b.dataset.go)?.scrollIntoView({ block: "start", behavior: "smooth" }); return; }
    if (b.dataset.s) { f.s = b.dataset.s; scrollTo(0, 0); }
    else if (b.dataset.lv) f.lv = f.lv.includes(b.dataset.lv) ? f.lv.filter((x) => x !== b.dataset.lv) : [...f.lv, b.dataset.lv];
    else if (b.closest("#csProg")) f.prog = b.dataset.v;
    else if (b.closest("#csSort")) f.sort = b.dataset.v;
    else if (b.id === "csOpen") opened = !opened;
    else if ("reset" in b.dataset) { f.lv = []; f.prog = "all"; }
    save(); draw();
  });
  draw();
  loadRank().then((r) => { if (r?.lectures && document.body.contains($("#clist"))) { RL = r.lectures; draw(); } });
}
