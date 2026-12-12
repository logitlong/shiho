// 重点（出处表）：#/rank[/<科目>]
// 每个论点在哪里被当成重点，全部是外部出处（tools/rank.mjs 生成 data/index/rank.json），不是 AI 的判断：
//   s 司法試験・y 予備試験（法務省 出題趣旨）、k 筑波（大学公开的既修者笔试 问题・出題趣旨）、i 讲师讲课时说的ランク、kato 加藤ゼミナール公开的一覧
// 筛选：点「司法試験」「筑波」等出处；选了几个时可以切换「同时出现」/「任一」。上面一行数字直接回答「司法和筑波重合多少」。
import { SUBJECTS, LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=292c715931";
import { loadRank } from "./store.js?v=292c715931";

let X;
export const initRank = (ctx) => (X = ctx);
const esc = (s) => X.esc(s);
export const SRC = [["s", "司法試験考过"], ["y", "予備試験考过"], ["k", "筑波入试考过"], ["kato", "加藤ゼミ频出论点"]];
// 讲师讲课时说的ランク：他实际用到的是这五级（字幕里没有出现过 D）
export const INST = ["A+", "A", "B+", "B", "C"];
const TIP = { s: "法務省公开的司法試験論文式的出題趣旨里，考过这个论点", y: "法務省公开的予備試験論文式的出題趣旨里，考过这个论点", k: "筑波大学法科大学院 既修者入学考试（官网公开的令和 2〜8 年度问题・出題趣旨）里，考过这个论点",
  kato: "补习班「加藤ゼミナール」的加藤喬律师公开的「司法試験の頻出論点まとめ」（2025 年，出过 2 次以上的论点）或 2022 年的「超重要論点」表里有" };
const SRC_NAME = { s: "司法試験", y: "予備試験", k: "筑波", i: "讲师", kato: "加藤" };
const RORD = ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-"];
export const instSet = (a) => [...new Set((a || []).map((x) => x.r))].sort((x, y) => RORD.indexOf(x) - RORD.indexOf(y));
// 这个论点 / 这一讲有没有某个出处。k 可以是 s / y / k / kato，或 "i:A+" 这样的讲师级别
export const hasSrc = (e, k) => !!e && (k.startsWith("i:") ? (e.i || []).some((x) => x.r === k.slice(2)) : k === "kato" ? !!(e.kato?.length || e.kato > 0) : Array.isArray(e[k]) ? e[k].length > 0 : e[k] > 0);
const yy = (k, y) => (k === "k" ? `R${y - 2018}` : `'${String(y).slice(2)}`); // 筑波按入学年度（令和），法務省按西历
const years = (e, k) => [...new Set((e[k] || []).map((x) => x.y))].sort((a, b) => b - a);

// 出处的小标记（讲次目录、规划清单也用）：司3 予1 筑2 讲A 加
export function lecBadges(e) {
  if (!e) return "";
  const i = instSet(e.i);
  return [e.s ? `<b class="rk rk-s" title="司法試験 論文出过的论点：${e.s} 次">司${e.s}</b>` : "", e.y ? `<b class="rk rk-y" title="予備試験 論文出过的论点：${e.y} 次">予${e.y}</b>` : "",
    e.k ? `<b class="rk rk-k" title="筑波既修者笔试出过的论点：${e.k} 次">筑${e.k}</b>` : "", i.length ? `<b class="rk rk-i" title="讲师讲课时说的ランク">${i.slice(0, 3).join("·")}</b>` : "",
    e.kato ? `<b class="rk rk-kato" title="加藤ゼミナール公开的重要论点">加</b>` : ""].join("");
}
// 筛选条（重点页和讲次目录共用）。sel：选中的出处；mode："and" 同时 / "or" 任一
export function filterBar(sel, mode, counts) {
  const chip = (k, v, cls, tip) => `<button class="rk-chip ${cls} ${sel.includes(k) ? "on" : ""}" data-rk="${k}" title="${tip}">${v}${counts ? `<i>${counts[k] ?? ""}</i>` : ""}</button>`;
  return `<div class="rk-bar"><span class="muted small">只看</span>${SRC.map(([k, v]) => chip(k, v, `rk-${k}`, TIP[k])).join("")}
    <span class="rk-inst"><span class="muted small" title="这套 YouTube 讲座的老师讲课时亲口说的ランク（按字幕原话）">本课讲师说的级别</span>${INST.map((r) => chip(`i:${r}`, r, "rk-i", `讲师说「${r.replace("+", "プラス")}ランク」的地方`)).join("")}</span>
    ${sel.length > 1 ? `<span class="rk-mode"><button data-rkm="and" class="${mode === "and" ? "on" : ""}">同时满足</button><button data-rkm="or" class="${mode === "or" ? "on" : ""}">任一</button></span>` : ""}
    ${sel.length ? `<button class="link" data-rk="">清除</button>` : ""}</div>`;
}
// 讲师的级别之间总是「任一」（选 A+ 和 A = 说过 A+ 或 A）；和其他出处之间按 mode
export function passes(e, sel, mode) {
  if (!sel.length) return true;
  const inst = sel.filter((k) => k.startsWith("i:")), other = sel.filter((k) => !k.startsWith("i:"));
  const conds = [...other.map((k) => hasSrc(e, k)), ...(inst.length ? [inst.some((k) => hasSrc(e, k))] : [])];
  return mode === "and" ? conds.every(Boolean) : conds.some(Boolean);
}
// 点筛选条：返回新的 [sel, mode]，没点到返回 null
export function clickBar(ev, sel, mode) {
  const c = ev.target.closest("[data-rk]"), m = ev.target.closest("[data-rkm]");
  if (m) return [sel, m.dataset.rkm];
  if (!c) return null;
  const k = c.dataset.rk;
  return [!k ? [] : sel.includes(k) ? sel.filter((x) => x !== k) : [...sel, k], mode];
}

const katoLine = (e) => (e.kato || []).map((x) => `<div><span class="rk-src rk-kato">加藤 ${x.v === 25 ? "2025" : "2022"}</span>${esc(x.item)}${x.n ? `<span class="muted">　司法試験 ${x.n} 回：${esc(x.ys || "")}</span>` : `<span class="muted">　（旧表「超重要論点」）</span>`}</div>`).join("");
let sel = [], mode = "and", open = new Set();
export async function viewRank(subj = "") {
  const { app } = X;
  app.innerHTML = `<div class="empty">读取中…</div>`;
  let R = null; try { R = await loadRank(); } catch {}
  if (!R?.topics) { app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 首页</a><h1>重点</h1></div><div class="empty">还没有生成。在电脑上跑 <code>node tools/rank.mjs</code>。</div>`; return; }
  if (!SUBJECT_BY_ID[subj]) subj = "";
  const all = Object.entries(R.topics).map(([id, e]) => ({ id, ...e })).filter((e) => !subj || e.sj === subj);
  const only = (a, b) => all.filter((e) => hasSrc(e, a) && !hasSrc(e, b)).length, both = all.filter((e) => hasSrc(e, "s") && hasSrc(e, "k")).length;
  const counts = Object.fromEntries([...SRC.map(([k]) => k), ...INST.map((r) => `i:${r}`)].map((k) => [k, all.filter((e) => hasSrc(e, k)).length]));
  const score = (e) => years(e, "k").length * 3 + years(e, "s").length * 2 + years(e, "y").length * 2 + ((e.i || []).some((x) => x.r[0] === "A") ? 1 : 0) + (e.kato ? 1 : 0);
  const rows = all.filter((e) => passes(e, sel, mode)).sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
  const U = R.sources, nU = (k) => U[k].units?.length || 0;
  const cell = (e, k) => { const ys = years(e, k); return ys.length ? `<span class="rk-n">${ys.length}</span><span class="rk-ys">${ys.map((y) => yy(k, y)).join(" ")}</span>` : ""; };
  const unitOf = (k, u) => U[k].units.find((x) => x.key === u);
  const evid = (e) => `<div class="rk-ev">
    ${["k", "s", "y"].map((k) => (e[k] || []).slice().sort((a, b) => b.y - a.y).map((x) => { const u = unitOf(k, x.u);
      return `<div><span class="rk-src rk-${k}">${SRC_NAME[k]}</span>${u?.pid ? `<a class="link" href="#/p/${u.pid}">${esc(u.label)}</a>` : `<span class="muted">${esc(u?.label || "")}</span>`}${u?.bal ? `<span class="rk-bal" title="be a lawyer 给这一年过去问标的ランク（页面没有写定义）">过去问 ${u.bal}</span>` : ""}　<q>${esc(x.q)}</q></div>`; }).join("")).join("")}
    ${(e.i || []).map((x) => { const l = LECTURE_BY_ID[x.lec]; return `<div><span class="rk-src rk-i">讲师 ${esc(x.r)}</span>${l ? `<a class="link" href="#/l/${x.lec}/${x.t}">第${l.n}講 ${X.fmt(x.t)}</a>` : ""}　<q>${esc(x.q)}</q></div>`; }).join("")}
    ${katoLine(e)}</div>`;
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 首页</a><h1>重点</h1><span class="muted small">每个论点在哪里被当成重点。全部来自外部出处，不是 AI 的判断；点一行看原文依据。</span></div>
    <div class="rk-tabs"><a href="#/rank" class="${!subj ? "on" : ""}">全部</a>${SUBJECTS.map((s) => `<a href="#/rank/${s.id}" class="${subj === s.id ? "on" : ""}">${esc(s.title)}</a>`).join("")}</div>
    <div class="rk-venn"><b>司法試験 和 筑波 的重合</b>${subj ? `（${esc(SUBJECT_BY_ID[subj].title)}）` : ""}：
      <button data-preset="s,k,and">两边都出过 <b>${both}</b></button><button data-preset="s">司法出过 <b>${counts.s}</b>（其中只在司法 ${only("s", "k")}）</button><button data-preset="k">筑波出过 <b>${counts.k}</b>（其中只在筑波 ${only("k", "s")}）</button>
      <span class="muted small">单位：论点。筑波只有 ${nU("k") / 3 | 0} 年的趣旨、每年题少，所以「只在司法」多是正常的。</span></div>
    ${filterBar(sel, mode, counts)}
    <div class="muted small rk-legend">筑波 = 筑波大学法科大学院的既修者入学考试（官网公开的题目和出題趣旨）。　讲师 = 这套 YouTube 讲座讲课的老师，他讲课时亲口说的「A ランク」「B ランク」。　加藤 = 补习班「加藤ゼミナール」的加藤喬律师公开的频出论点表（2025 年版为主）。</div>
    <div class="muted small" style="margin:6px 0 10px">${rows.length} 个论点　·　排序：筑波出题年数 ×3 ＋ 司法・予備出题年数 ×2 ＋ 讲师 A ＋ 加藤（只是排列顺序，不是评分）</div>
    <table class="rk-table"><thead><tr><th>论点</th><th class="rk-s">司法試験</th><th class="rk-y">予備試験</th><th class="rk-k">筑波</th><th class="rk-i">讲师</th><th class="rk-kato">加藤</th><th>讲次</th></tr></thead><tbody>
    ${rows.slice(0, 600).map((e) => `<tr data-id="${e.id}" class="${open.has(e.id) ? "open" : ""}">
      <td class="rk-name"><a href="#/t/${e.id}" title="论点页">${esc(e.n)}</a>${subj ? "" : `<span class="muted small">　${esc(SUBJECT_BY_ID[e.sj].title)}</span>`}</td>
      <td>${cell(e, "s")}</td><td>${cell(e, "y")}</td><td>${cell(e, "k")}</td><td>${instSet(e.i).join(" · ")}</td><td>${e.kato ? (Math.max(0, ...e.kato.map((x) => x.n || 0)) ? `<span class="rk-n">${Math.max(...e.kato.map((x) => x.n || 0))}</span><span class="rk-ys">回</span>` : "●") : ""}</td>
      <td class="rk-lec">${(e.lec || []).slice(0, 3).map((id) => `<a href="#/l/${id}" class="${X.state().lectures[id]?.done ? "done" : ""}">第${LECTURE_BY_ID[id].n}講</a>`).join(" ")}${e.lec?.length > 3 ? " …" : ""}</td></tr>
      ${open.has(e.id) ? `<tr class="rk-evrow"><td colspan="7">${evid(e)}</td></tr>` : ""}`).join("")}
    </tbody></table>${rows.length > 600 ? `<div class="empty">只显示前 600 个，选科目或筛选后看其余的。</div>` : ""}
    <div class="rk-foot muted small"><b>出处</b>（${esc(R.at)} 生成）<br>
      司法試験：${esc(U.s.by)}，已对应 ${nU("s")} 题。　予備試験：${esc(U.y.by)}，已对应 ${nU("y")} 题。<br>
      筑波：<a class="link" href="${U.k.url}" target="_blank" rel="noopener">${esc(U.k.by)} ↗</a>，已对应 ${nU("k") / 3 | 0} 年（令和 2〜8 年度）。${esc(U.k.note || "")}<br>
      讲师：${esc(U.i.by)}。他用的是 A+・A・B+・B・C 五级；语音识别没听清字母的没有收。<br>
      加藤：<a class="link" href="${U.kato.url}" target="_blank" rel="noopener">${esc(U.kato.by)} ↗</a>；旧表 <a class="link" href="${U.kato.old?.url}" target="_blank" rel="noopener">${esc(U.kato.old?.by || "")} ↗</a>。次数和年份是加藤数的，和左边按出題趣旨对应出来的次数可能不一样。<br>
      ${U.bal ? `展开后「过去问 A/B/C」：<a class="link" href="${U.bal.url}" target="_blank" rel="noopener">${esc(U.bal.by)} ↗</a>。` : ""}<br>
      「出过」的认定：AI 只负责读出題趣旨、把题目对应到论点，并抄下趣旨里的原句；原文里找不到的句子已经丢掉。对应可能有漏，点开一行可以看依据。伊藤塾的ランク只在付费教材里，没有公开，所以没有。</div>`;
  app.onclick = (ev) => {
    if (!location.hash.startsWith("#/rank")) return;
    const p = ev.target.closest("[data-preset]");
    if (p) { const [a, b, m] = p.dataset.preset.split(","); sel = b ? [a, b] : [a]; mode = m || "and"; return viewRank(subj); }
    const r = clickBar(ev, sel, mode); if (r) { [sel, mode] = r; return viewRank(subj); }
    if (ev.target.closest("a")) return;
    const tr = ev.target.closest("tr[data-id]"); if (tr) { const id = tr.dataset.id; open.has(id) ? open.delete(id) : open.add(id); const y = scrollY; viewRank(subj).then(() => scrollTo(0, y)); }
  };
}

// 论点页（system.js）里的「重点出处」一栏
export async function topicEvidence(id) {
  let R = null; try { R = await loadRank(); } catch {}
  const e = R?.topics?.[id]; if (!e) return "";
  const U = R.sources;
  const line = (k) => { const ys = years(e, k); return ys.length ? `<span class="rk-src rk-${k}">${SRC_NAME[k]} ${ys.length} 次</span><span class="muted small">${ys.map((y) => yy(k, y)).join(" ")}</span>　` : ""; };
  return `<div class="tp-sec"><div class="lk-h">重点出处<span class="muted small"><a class="link" href="#/rank/${e.sj}">全部重点 →</a></span></div>
    <div>${line("s")}${line("y")}${line("k")}${instSet(e.i).length ? `<span class="rk-src rk-i">讲师 ${instSet(e.i).join("·")}</span>　` : ""}</div>
    <div class="rk-ev">${["k", "s", "y"].map((k) => (e[k] || []).slice().sort((a, b) => b.y - a.y).map((x) => { const u = U[k].units.find((z) => z.key === x.u);
      return `<div>${u?.pid ? `<a class="link" href="#/p/${u.pid}">${esc(u.label)}</a>` : `<span class="muted">${esc(u?.label || "")}</span>`}　<q>${esc(x.q)}</q></div>`; }).join("")).join("")}
    ${(e.i || []).map((x) => { const l = LECTURE_BY_ID[x.lec]; return l ? `<div><a class="link" href="#/l/${x.lec}/${x.t}">讲师 ${esc(x.r)}　第${l.n}講 ${X.fmt(x.t)}</a>　<q>${esc(x.q)}</q></div>` : ""; }).join("")}${katoLine(e)}</div></div>`;
}
