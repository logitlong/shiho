// 体系图、讲次的位置、论点网
//   #/sys/<科目>[/<节点>]   科目体系图：法律的 編・章・節 → 讲次 → 论点
//   #/t/<论点id>            论点页：讲到它的讲次、条文、判例、和其他论点的关系
// 数据：loadSystem()（tools/graph.mjs，条文 ↔ 讲次）、loadTopics()（tools/topics.mjs，论点网）
import { SUBJECTS, LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=cd7ec33418";
import { loadSystem, loadTopics, ENV } from "./store.js?v=cd7ec33418";
import { linkLaws, SUBJECT_LAW, lectureLaw } from "./laws.js?v=cd7ec33418";
import { topicEvidence } from "./rank.js?v=cd7ec33418";

let X;
export const initSystem = (ctx) => (X = ctx);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const done = (id) => !!X.state().lectures[id]?.done;
const REL = { 前提: "前提", 対比: "对比", 発展: "发展", 関連: "相关" };
const KIND = { 論点: "论点", 制度: "制度", 概念: "概念" };
const artLabel = (a) => a.includes(":") ? a.split(":")[1].replace("_", "条の") + "条" : `${a.replace("_", "条の")}条`;
const lawName = { "321CONSTITUTION": "憲法", "129AC0000000089": "民法", "140AC0000000045": "刑法", "408AC0000000109": "民訴法", "323AC0000000131": "刑訴法" };
// 条文写成「民法94条」这种文字，交给 linkLaws 变成可点的链接
const artText = (a, law) => a.includes(":") ? `${lawName[a.split(":")[0]] || ""}${artLabel(a)}` : `${lawName[law] || ""}${artLabel(a)}`;

export function nodePath(sub, i) { const o = []; while (i >= 0) { o.unshift(i); i = sub.nodes[i].p; } return o; }
const lecLink = (id, t, cls = "") => {
  const l = LECTURE_BY_ID[id]; if (!l) return "";
  return `<a class="lchip ${done(id) ? "done" : ""} ${cls}" href="#/l/${id}${t != null ? `/${t}` : ""}" title="${esc(SUBJECT_BY_ID[l.subject].title)} 第${l.n}講 ${esc(l.title)}">
    <span class="d"></span><span class="n">第${l.n}講</span><span class="tt">${esc(l.title)}</span>${t != null ? `<span class="ts">${X.fmt(t)}</span>` : ""}</a>`;
};
const topicLink = (t, extra = "") => `<a class="tchip k-${t.kind}" href="#/t/${t.id}" title="${esc(t.summary)}">${esc(t.name)}${extra}</a>`;

// 论点网的索引（按 id、按讲次、按节点、关系）
const topicIdx = {};
async function topicsOf(subj) {
  if (topicIdx[subj]) return topicIdx[subj];
  const d = await loadTopics(subj);
  if (!d?.topics) return null;
  const byId = {}, byLec = {}, byNode = {}, rels = {};
  for (const t of d.topics) {
    byId[t.id] = t;
    (byNode[t.node] ||= []).push(t);
    for (const x of t.lectures) (byLec[x.id] ||= []).push({ t, at: x.t, main: x.main });
  }
  for (const r of d.rel) {
    if (!byId[r.a] || !byId[r.b]) continue;
    (rels[r.a] ||= []).push({ ...r, other: r.b, dir: "out" });
    (rels[r.b] ||= []).push({ ...r, other: r.a, dir: "in" });
  }
  return (topicIdx[subj] = { d, byId, byLec, byNode, rels });
}
export async function topicById(id) {
  const subj = id.split("-")[0];
  const T = await topicsOf(subj);
  return T && { T, t: T.byId[id] };
}
// 关系的说明文字：前提有方向（a 是 b 的前提）
function relWord(r) {
  // out：当前论点是对方的前提（对方以它为前提）；in：对方是当前论点的前提
  if (r.type === "前提") return r.dir === "out" ? "以它为前提 →" : "← 先要懂";
  if (r.type === "発展") return r.dir === "out" ? "进一步 →" : "← 基础";
  return REL[r.type];
}

// ---------- 讲次页顶部：这一讲在体系里的位置 ----------
export async function renderLecturePos(el, id) {
  if (!el) return;
  let sys; try { sys = await loadSystem(); } catch { return; }
  const lec = LECTURE_BY_ID[id], sub = sys?.subjects?.[lec.subject], x = sub?.lec?.[id];
  if (!x || x.node < 0) return;
  const crumbs = (n) => nodePath(sub, n).map((i) => `<a href="#/sys/${lec.subject}/${i}">${esc(sub.nodes[i].t)}</a>`).join(`<span class="sep">›</span>`);
  // 同一位置的其他讲
  // 同一位置的其他讲：取讲次离这一讲最近的几讲
  const all = Object.entries(sub.lec).filter(([lid, y]) => lid !== id && (y.node === x.node || y.also?.includes(x.node))).map(([lid]) => lid);
  const same = all.slice().sort((a, b) => Math.abs(LECTURE_BY_ID[a].n - lec.n) - Math.abs(LECTURE_BY_ID[b].n - lec.n))
    .slice(0, 6).sort((a, b) => LECTURE_BY_ID[a].n - LECTURE_BY_ID[b].n);
  el.innerHTML = `<span class="pos-k">体系</span><span class="crumbs"><a href="#/sys/${lec.subject}">${esc(SUBJECT_BY_ID[lec.subject].title)}</a><span class="sep">›</span>${crumbs(x.node)}${x.guess ? `<span class="muted small" title="这一讲几乎没提条文，位置按前后的讲推定">（推定）</span>` : ""}</span>
    ${x.also?.length ? `<span class="pos-also">也涉及 ${x.also.map((n) => `<a href="#/sys/${lec.subject}/${n}">${esc(sub.nodes[n].t)}</a>`).join("、")}</span>` : ""}
    ${same.length ? `<span class="pos-same">同一位置 ${same.map((lid) => `<a href="#/l/${lid}" class="${done(lid) ? "done" : ""}" title="${esc(LECTURE_BY_ID[lid].title)}">第${LECTURE_BY_ID[lid].n}講</a>`).join(" ")}${all.length > same.length ? ` <a href="#/sys/${lec.subject}/${x.node}">…共 ${all.length} 讲</a>` : ""}</span>` : ""}`;
}

// ---------- 讲次页「关联」标签 ----------
export async function renderLinksTab(body, id, seekable) {
  const lec = LECTURE_BY_ID[id];
  body.innerHTML = `<div class="empty">读取中…</div>`;
  const [sys, T] = await Promise.all([loadSystem().catch(() => null), topicsOf(lec.subject)]);
  const x = sys?.subjects?.[lec.subject]?.lec?.[id];
  const law = lectureLaw(lec);
  let html = "";
  const mine = (T?.byLec[id] || []).slice().sort((a, b) => (b.main - a.main) || ((a.at ?? 1e9) - (b.at ?? 1e9)));
  if (mine.length) {
    html += `<div class="lk-sec"><div class="lk-h">这一讲的论点<span class="muted small">点论点名看它在整个科目里的位置和关系</span></div>`;
    for (const { t, at, main } of mine) {
      const rels = (T.rels[t.id] || []);
      const others = t.lectures.filter((y) => y.id !== id);
      html += `<div class="lk-topic ${main ? "" : "minor"}">
        <div class="lk-tt">${topicLink(t)}<span class="kind">${KIND[t.kind]}</span>${!main ? `<span class="muted small">（顺带提到）</span>` : ""}
          ${at != null && seekable ? `<button class="tlink" data-t="${at}">${X.fmt(at)}</button>` : ""}</div>
        <div class="lk-sum">${esc(t.summary)}</div>
        ${t.zh ? `<div class="lk-zh">${esc(t.zh)}</div>` : ""}
        ${rels.length ? `<div class="lk-rels">${rels.map((r) => `<div class="lk-rel"><span class="rt r-${r.type}">${relWord(r)}</span>${topicLink(T.byId[r.other])}<span class="why">${esc(r.why)}</span></div>`).join("")}</div>` : ""}
        ${others.length ? `<div class="lk-more"><span class="muted small">也在</span>${others.map((y) => lecLink(y.id, y.t, y.main ? "" : "minor")).join("")}</div>` : ""}
      </div>`;
    }
    html += `</div>`;
  } else if (!T) {
    html += `<div class="lk-sec muted small">这一科的论点网还没生成。</div>`;
  }
  if (x?.arts?.length) {
    html += `<div class="lk-sec"><div class="lk-h">这一讲的条文<span class="muted small">点条文看原文和讲到它的其他讲</span></div>
      <div class="lk-arts">${x.arts.map(([a, w]) => `<span class="art" style="--w:${Math.min(1, w / 8)}">${artText(a, law)}</span>`).join("")}
      ${(x.other || []).map(([l, a]) => `<span class="art other">${artText(`${l}:${a}`, law)}</span>`).join("")}</div></div>`;
  }
  if (!html) html = `<div class="empty">还没有这一讲的关联信息。</div>`;
  body.innerHTML = html;
  linkLaws(body.querySelector(".lk-arts"), law);
}

// ---------- 条文弹窗下面：讲到这一条的讲次 ----------
export async function lectureRefsHtml(lawId, art) {
  let sys; try { sys = await loadSystem(); } catch { return ""; }
  const list = sys?.articles?.[lawId]?.[art];
  if (!list?.length) return `<div class="law-refs muted small">讲义里还没有讲到这一条。</div>`;
  return `<div class="law-refs"><div class="lr-h">讲到这一条（${list.length} 讲，按讲得多少排）</div>
    ${list.slice(0, 12).map(([id, , t]) => lecLink(id, t)).join("")}${list.length > 12 ? `<span class="muted small">…还有 ${list.length - 12} 讲</span>` : ""}</div>`;
}

// ---------- 科目体系图 ----------
export async function viewSystem(subj, focus) {
  const { app, $ } = X;
  let sys;
  app.innerHTML = `<div class="empty">读取中…</div>`;
  try { sys = await loadSystem(); } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const have = SUBJECTS.filter((s) => sys.subjects[s.id]);
  if (!have.length) { app.innerHTML = `<div class="empty">还没有可以做体系图的内容。</div>`; return; }
  const s = SUBJECT_BY_ID[subj] && sys.subjects[subj] ? SUBJECT_BY_ID[subj] : SUBJECT_BY_ID[X.pref.get("sysSubj", have[0].id)] || have[0];
  if (!sys.subjects[s.id]) return viewSystem(have[0].id);
  X.pref.set("sysSubj", s.id);
  const sub = sys.subjects[s.id];
  const T = await topicsOf(s.id);
  const showAll = X.pref.get("sysAll", false), showTopics = X.pref.get("sysTopics", true);

  // 每个节点（含下级）有哪些讲、学完几讲
  const n = sub.nodes.length;
  const direct = Array.from({ length: n }, () => []), also = Array.from({ length: n }, () => []);
  for (const l of s.lectures) { const x = sub.lec[l.id]; if (x?.node >= 0) { direct[x.node].push(l.id); for (const a of x.also || []) also[a].push(l.id); } }
  const total = Array(n).fill(0), fin = Array(n).fill(0), tps = Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let k = i; k >= 0; k = sub.nodes[k].p) {
    total[k] += direct[i].length; fin[k] += direct[i].filter(done).length; tps[k] += (T?.byNode[i] || []).length;
  }
  const focusN = focus != null && focus !== "" ? +focus : -1;
  const onPath = new Set(focusN >= 0 ? nodePath(sub, focusN) : []);
  const rows = sub.nodes.map((nd, i) => {
    if (!showAll && !total[i] && !also[i].length && !tps[i]) return "";
    const pct = total[i] ? Math.round((fin[i] / total[i]) * 100) : 0;
    const tlist = showTopics ? (T?.byNode[i] || []) : [];
    const hasBody = direct[i].length || also[i].length || tlist.length;
    return `<div class="sy-node lv${Math.min(nd.lv, 5)} ${onPath.has(i) ? "on" : ""} ${i === focusN ? "focus" : ""} ${!total[i] && !tps[i] ? "empty-n" : ""}" id="sy${i}" style="--lv:${nd.lv}">
      <div class="sy-h"><a class="sy-t" href="#/laws/${sub.law}/${nd.a}" title="在条文页打开">${esc(nd.t)}</a>
        ${total[i] ? `<span class="sy-m"><i style="width:${pct}%"></i></span><span class="sy-c">${fin[i]}/${total[i]} 講</span>` : ""}
        ${tps[i] && showTopics ? `<span class="sy-c">论点 ${tps[i]}</span>` : ""}</div>
      ${hasBody ? `<div class="sy-b">
        ${direct[i].map((id) => lecLink(id, null)).join("")}
        ${also[i].map((id) => lecLink(id, null, "minor")).join("")}
        ${tlist.length ? `<div class="sy-tp">${tlist.map((t) => topicLink(t)).join("")}</div>` : ""}
      </div>` : ""}
    </div>`;
  }).join("");
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/s/${s.id}">← ${esc(s.title)} 讲次</a><h1>体系图</h1>
      <span class="sy-subj">${have.map((x) => `<a href="#/sys/${x.id}" class="${x.id === s.id ? "on" : ""}">${esc(x.title)}</a>`).join("")}</span></div>
    <div class="sy-bar">
      <span class="muted small">按${esc(lawName[sub.law] || "")}的編・章・節排列：讲次按讲义里引用的条文挂上去。淡色的讲次是「也涉及这里」。${T ? `论点 ${T.d.topics.length} 个、关系 ${T.d.rel.length} 条。` : "论点网还没生成。"}</span>
      <label><input type="checkbox" id="syT" ${showTopics ? "checked" : ""}> 显示论点</label>
      <label><input type="checkbox" id="syA" ${showAll ? "checked" : ""}> 显示没讲到的条目</label>
      <span class="sy-legend"><span class="lchip done"><span class="d"></span>学完</span><span class="lchip"><span class="d"></span>没学</span>
        <a class="tchip k-論点">论点</a><a class="tchip k-制度">制度</a><a class="tchip k-概念">概念</a></span>
    </div>
    <div class="sy-tree">${rows}</div>`;
  $("#syT").onchange = (e) => { X.pref.set("sysTopics", e.target.checked); viewSystem(s.id, focus); };
  $("#syA").onchange = (e) => { X.pref.set("sysAll", e.target.checked); viewSystem(s.id, focus); };
  if (focusN >= 0) setTimeout(() => document.getElementById(`sy${focusN}`)?.scrollIntoView({ block: "center" }), 30);
}

// ---------- 论点页 ----------
export async function viewTopic(id) {
  const { app } = X;
  app.innerHTML = `<div class="empty">读取中…</div>`;
  const r = await topicById(id);
  if (!r?.t) { app.innerHTML = `<div class="empty">没有这个论点（论点网可能重新生成过）。<a class="link" href="#/sys">回体系图</a></div>`; return; }
  const { T, t } = r;
  const subj = id.split("-")[0], s = SUBJECT_BY_ID[subj];
  let sys = null; try { sys = await loadSystem(); } catch {}
  const sub = sys?.subjects?.[subj];
  const law = SUBJECT_LAW[subj];
  const rels = T.rels[t.id] || [];
  const groups = ["前提", "対比", "発展", "関連"].map((k) => [k, rels.filter((x) => x.type === k)]).filter(([, a]) => a.length);
  const pos = sub && t.node >= 0 ? nodePath(sub, t.node).map((i) => `<a href="#/sys/${subj}/${i}">${esc(sub.nodes[i].t)}</a>`).join(`<span class="sep">›</span>`) : "";
  // 同一位置的其他论点
  const near = (T.byNode[t.node] || []).filter((x) => x.id !== t.id);
  const evidence = await topicEvidence(t.id); // 重点出处：司法試験・筑波出过几次、讲师说的ランク
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/sys/${subj}/${t.node >= 0 ? t.node : ""}">← ${esc(s.title)} 体系图</a></div>
    <div class="tp-page">
      <div class="tp-main">
        <div class="tp-kind k-${t.kind}">${KIND[t.kind]}</div>
        <h1 class="tp-name">${esc(t.name)}</h1>
        ${t.alias?.length ? `<div class="muted small">也叫：${t.alias.map(esc).join("、")}</div>` : ""}
        ${pos ? `<div class="tp-pos"><span class="pos-k">体系</span><span class="crumbs">${pos}</span></div>` : ""}
        <p class="tp-sum">${esc(t.summary)}</p>
        ${t.zh ? `<p class="tp-zh">${esc(t.zh)}</p>` : ""}
        ${evidence}
        ${t.arts.length ? `<div class="tp-sec"><div class="lk-h">条文</div><div class="lk-arts">${t.arts.map((a) => `<span class="art">${artText(a, law)}</span>`).join("")}</div></div>` : ""}
        <div class="tp-sec"><div class="lk-h">讲到它的讲次<span class="muted small">深色 = 正面讲，淡色 = 顺带提到</span></div>
          ${t.lectures.map((y) => lecLink(y.id, y.t, y.main ? "" : "minor")).join("")}</div>
        ${t.cases.length ? `<div class="tp-sec"><div class="lk-h">判例</div>${t.cases.map((c) => `<a class="case-chip" href="#/cases/all/${encodeURIComponent(c)}" title="在判例索引里找">${esc(c)}</a>`).join("")}</div>` : ""}
        ${t.cards.length ? `<div class="tp-sec"><div class="lk-h">论证卡片</div><span class="muted small">${t.cards.length} 张：</span>${[...new Set(t.cards.map((k) => k.split("#")[0]))].map((lid) => `<a class="link" href="#/l/${lid}//cards">第${LECTURE_BY_ID[lid]?.n}講的卡片</a>`).join("　")}</div>` : ""}
        <div class="tp-sec" id="tpMishu" hidden></div>
      </div>
      <div class="tp-side">
        <div class="lk-h">和其他论点的关系</div>
        ${groups.length ? groups.map(([k, a]) => `<div class="tp-rg"><div class="tp-rk r-${k}">${REL[k]}</div>
          ${a.map((x) => `<div class="lk-rel">${x.type === "前提" || x.type === "発展" ? `<span class="rt r-${x.type}">${relWord(x)}</span>` : ""}${topicLink(T.byId[x.other])}${x.cross ? `<span class="cross" title="跨章节的联系">跨章</span>` : ""}<span class="why">${esc(x.why)}</span></div>`).join("")}</div>`).join("")
          : `<div class="muted small">还没有标出关系。</div>`}
        ${near.length ? `<div class="lk-h" style="margin-top:22px">同一位置的论点</div><div class="sy-tp">${near.map((x) => topicLink(x)).join("")}</div>` : ""}
      </div>
    </div>`;
  linkLaws(app.querySelector(".tp-main"), law);
  mishuRefs(t.id);
}
// 未修・教养里讲到这个论点的节（原文里字面出现了论点名）和你挂上这个论点的教养卡片；书只在本机，没开本机服务就不显示
async function mishuRefs(tid) {
  if (ENV.api == null) return;
  let r; try { r = await (await fetch(`${ENV.api}/api/mishu/topic-refs/${tid}`)).json(); } catch { return; }
  const el = document.getElementById("tpMishu"); if (!el || (!r.items?.length && !r.cards?.length)) return;
  el.hidden = false;
  el.innerHTML = `<div class="lk-h">未修・教养里讲到它<span class="muted small">原文里出现了论点名（字面匹配，写明命中的词）</span></div>
    ${(r.cards || []).map((c) => `<a class="lchip" href="#/m/read/${c.bid}/${c.uid}" title="你挂上这个论点的${c.type === "method" ? "方法卡" : "论点卡"}"><span class="n">${c.type === "method" ? "方法卡" : "论点卡"}</span><span class="tt">${esc(c.name || "")}</span><span class="ts">${esc(c.book)}</span></a>`).join("")}
    ${(r.items || []).map((x) => `<a class="lchip minor" href="#/m/read/${x.bid}/${x.uid}" title="命中：${esc(x.terms.join("・"))}"><span class="n">${esc(x.book)}</span><span class="tt">${esc(x.title)}</span><span class="ts">${esc(x.terms.join("・"))}</span></a>`).join("")}`;
}
