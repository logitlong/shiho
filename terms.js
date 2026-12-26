// 法律术语的记忆：每讲约 60 个术语，只看一遍记不住（2026-12-22）。
//   ② 听读日语 一开头先「过一遍」：看词 → 自己说读音和意思 → 对照。说「认识」的不再打扰，「没记住」的进复习。
//   复习：到期的术语每 10 个合成 1 条，一天最多 2 条（20 个），算在「每天最多 15 条 / 15 分钟」里，不另外加量。
// 不判断哪个术语重要：全部列出来，由学习者自己点。释义和读音来自讲次脚本（terms）。
// 术语本（#/terms）：所有加进来的术语在一处看、筛选、过一遍、移出（2026-12-27）。
// 记录：S.srev["讲id#t:术语"] = {ja, yomi, zh, note, ex, due, iv, n, add:加入时间, off:true=已移出}；移出只做标记不删键，不然同步合并时会从云端回来；S.study[讲id].tk = [认识的术语…]
import { speak } from "./speak.js?v=af7f415c75";
import { LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=af7f415c75";

let X;
export function initTerms(ctx) { X = ctx; }
export const GROUP = 10, MAX_GROUPS = 2;
const srev = () => (X.state().srev ||= {});
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
export const isTerm = (k) => k.includes("#t:");
export const termKey = (id, ja) => `${id}#t:${ja}`;
// 同一个词可能在别的讲里已经加过：按词找
const findKey = (ja) => { const e = `#t:${ja}`; const ks = Object.keys(srev()).filter((k) => k.endsWith(e)); return ks.find((k) => !srev()[k].off) || ks[0]; };
export const hasTerm = (ja) => { const k = findKey(ja); return !!k && !srev()[k].off; };
export function addTerm(id, t) { const k = findKey(t.ja) || termKey(id, t.ja); const { off, ...old } = srev()[k] || { n: 0 }; srev()[k] = { ...old, ...t, due: addDays(1), iv: 1, add: off || !old.add ? Date.now() : old.add }; X.save(); }
export function dropTerm(ja) { const e = `#t:${ja}`; for (const [k, v] of Object.entries(srev())) if (k.endsWith(e)) v.off = true; X.save(); }
// 点 ＋ / ✓ 用：加入或移出，并告诉人去哪里看
export function toggleTerm(id, t) {
  if (hasTerm(t.ja)) { dropTerm(t.ja); X.toast("已移出术语本"); }
  else { addTerm(id, t); X.toast(`已加入术语本（共 ${allTerms().length} 个），在顶栏「术语」里看`, 2600); }
}
// 点词「＋ 加入复习」用
export const bookOf = (id) => ({ has: hasTerm, toggle: (t) => toggleTerm(id, t) });

// 这一讲的术语（按出现顺序去重）；known = 以前的讲里已经说过「认识」、或已经在复习里的
export function lectureTerms(id, doc) {
  const seen = new Set(), out = [], known = new Set(Object.values(X.state().study || {}).flatMap((v) => v?.tk || []));
  for (const sec of doc?.sections || []) for (const st of sec.steps) for (const t of st.terms || []) {
    const ja = String(t.ja || "").trim(); if (!ja || seen.has(ja)) continue;
    seen.add(ja); out.push({ ja, yomi: t.yomi || "", zh: t.zh || "", known: known.has(ja) || hasTerm(ja) });
  }
  return out;
}

export function dueTerms() {
  const t = new Date().toLocaleDateString("sv-SE");
  return Object.entries(srev()).filter(([k, v]) => isTerm(k) && !v.off && v.due && v.due <= t).sort((a, b) => a[1].due.localeCompare(b[1].due)).map(([k]) => k);
}

// 一组卡片：看词 → 看答案 → 打分。list = [{ja, yomi, zh, note, ex, k}]；onGrade(t, 0|1|2)；onDone()
// two = true 时只有「没记住 / 认识」两档（第一遍过术语用）
export function drill(box, list, { two = false, onGrade, onDone, title = "" }) {
  const { esc } = X; let i = 0, open = false;
  const G = two ? [["0", "没记住 → 进复习"], ["2", "认识"]] : [["0", "忘了"], ["1", "模糊"], ["2", "记得"]];
  const draw = () => {
    if (!box.isConnected) return off();
    if (i >= list.length) { off(); return onDone(); }
    const t = list[i];
    box.innerHTML = `<div class="tm-card"><div class="muted small">${title}第 ${i + 1} / ${list.length} 个</div>
      <div class="tm-w" lang="ja">${esc(t.ja)}</div>
      ${open ? `<div class="tm-a"><b lang="ja">${esc(t.yomi || "")}</b><span>${esc(t.zh || "（没有释义）")}</span></div>${t.note ? `<div class="small">${esc(t.note)}</div>` : ""}${t.ex ? `<div class="small muted" lang="ja">${esc(t.ex)}</div>` : ""}
        <div class="st-btns">${G.map(([g, n], x) => `<button data-tg="${g}" class="${two && g === "2" ? "act" : ""}">${n} <kbd>${x + 1}</kbd></button>`).join("")}<button data-ts>▶ 再听</button></div>`
        : `<div class="muted small">先说出读音和意思，再对照</div><div class="st-btns"><button class="act" data-to>看答案 <kbd>空格</kbd></button><button data-ts>▶ 听读音</button></div>`}</div>`;
    box.querySelector("[data-to]")?.addEventListener("click", show);
    box.querySelector("[data-ts]").onclick = () => speak(t.ja, { rate: 0.8 });
    box.querySelectorAll("[data-tg]").forEach((b) => (b.onclick = () => grade(+b.dataset.tg)));
  };
  const show = () => { open = true; draw(); speak(list[i].ja, { rate: 0.8 }); };
  const grade = (g) => { onGrade(list[i], g); i++; open = false; draw(); };
  const key = (e) => {
    if (!box.isConnected) return off();
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!open && (e.key === " " || e.key === "Enter")) { e.preventDefault(); e.stopPropagation(); show(); }
    else if (open && G[+e.key - 1]) { e.preventDefault(); e.stopPropagation(); grade(+G[+e.key - 1][0]); }
  };
  const off = () => document.removeEventListener("keydown", key, true);
  document.addEventListener("keydown", key, true);
  X.onLeave(off);
  draw();
}
// 复习里的一条（最多 10 个术语）：按记得牢不牢安排下一次；间隔超过半年就算记住了，不再出现
export function reviewGroup(box, keys, onDone) {
  const list = keys.map((k) => ({ k, ...srev()[k] })).filter((t) => t.ja);
  drill(box, list, { title: "术语 · ", onDone, onGrade(t, g) {
    const v = srev()[t.k]; if (!v) return;
    v.iv = g === 2 ? Math.round((v.iv || 1) * 2.5) : g === 1 ? Math.max(1, Math.round((v.iv || 1) * 1.2)) : 1;
    v.n = (v.n || 0) + 1; v.at = Date.now(); v.due = v.iv > 180 ? "" : addDays(v.iv);
    X.save();
  } });
}
export const termFrom = (k) => { const id = k.split("#")[0], l = LECTURE_BY_ID[id]; return l ? `${SUBJECT_BY_ID[l.subject].title} 第${l.n}講` : ""; };

// ---------- 术语本（#/terms） ----------
// 全部没移出的术语；同一个词在两台设备上从不同的讲加过时只算一个
export function allTerms() {
  const by = new Map();
  for (const [k, v] of Object.entries(srev())) if (isTerm(k) && !v.off && v.ja && !by.has(v.ja)) by.set(v.ja, { k, ...v });
  return [...by.values()];
}
const stOf = (t) => !t.due ? "ok" : t.due <= X.today() ? "due" : "wait";
export function viewTerms() {
  const { app, $, esc } = X;
  let st = "", hide = false, gone = new Set(); // gone：刚移出的，留在原位可以放回
  const lecOf = (k) => LECTURE_BY_ID[k.split("#")[0]];
  const subj = [...new Set(allTerms().map((t) => lecOf(t.k)?.subject).filter(Boolean))];
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 今天</a><h1>术语本</h1><span class="muted small">学习时点 ＋ 加入的、过术语时「没记住」的，都在这里</span></div>
    <div class="tabs" id="tbTabs"></div>
    <div class="row search-f tb-f">${subj.length > 1 ? `<select id="tbS" aria-label="科目"><option value="">全部科目</option>${subj.map((s) => `<option value="${s}">${esc(SUBJECT_BY_ID[s].title)}</option>`).join("")}</select>` : ""}
      <select id="tbO" aria-label="排序"><option value="new">最近加入的在前</option><option value="lec">按讲次</option></select><input id="tbQ" placeholder="筛选：日文、假名、中文">
      <button id="tbHide">遮住读音和意思</button><button class="act" id="tbGo">过一遍</button></div>
    <div id="tbDrill"></div><div id="tbList"></div>`;
  const list = () => {
    const sj = $("#tbS")?.value || "", q = $("#tbQ").value.trim();
    const xs = Object.values(Object.fromEntries([...allTerms(), ...[...gone].map((k) => ({ k, ...srev()[k] }))].map((t) => [t.ja, t])))
      .filter((t) => (!st || stOf(t) === st) && (!sj || lecOf(t.k)?.subject === sj) && (!q || [t.ja, t.yomi, t.zh, t.note].some((x) => x?.includes(q))));
    const at = (t) => t.add || t.t || 0;
    return $("#tbO").value === "lec" ? xs.sort((a, b) => a.k.localeCompare(b.k)) : xs.sort((a, b) => at(b) - at(a));
  };
  const draw = () => {
    const all = allTerms(), n = (s) => all.filter((t) => stOf(t) === s).length, xs = list(), byLec = $("#tbO").value === "lec";
    $("#tbTabs").innerHTML = [["", "全部", all.length], ["due", "今天要复习", n("due")], ["wait", "复习中", n("wait")], ["ok", "已记住", n("ok")]]
      .map(([k, name, c]) => `<button data-st="${k}" class="${k === st ? "on" : ""}">${name}（${c}）</button>`).join("");
    let last = null;
    $("#tbList").innerHTML = xs.map((t) => {
      const l = lecOf(t.k), from = termFrom(t.k), off = gone.has(t.k), s = stOf(t);
      const h = byLec && from !== last ? `<div class="fav-lec">${from ? `<a class="link" href="#/l/${l.id}">${esc(from)}　${esc(l.title)}</a>` : "其他"}</div>` : ""; last = from;
      return `${h}<div class="tb-row ${off ? "off" : ""}"><div class="tb-w"><button data-say="${esc(t.ja)}" lang="ja" title="点一下朗读">${esc(t.ja)}</button><i class="tb-h" lang="ja">${esc(t.yomi || "")}</i></div>
        <div class="tb-m"><div class="tb-h">${esc(t.zh || "（没有释义）")}${t.note ? `<div class="muted small">${esc(t.note)}</div>` : ""}</div>${t.ex ? `<div class="muted small" lang="ja">${esc(t.ex)}</div>` : ""}</div>
        <div class="tb-i small muted">${from && !byLec ? `<a class="link" href="#/l/${l.id}" title="${esc(l.title)}">${esc(from)}</a>` : ""}<span class="${s === "due" ? "tb-due" : ""}">${s === "ok" ? "已记住" : s === "due" ? "今天复习" : `${+t.due.slice(5, 7)}月${+t.due.slice(8)}日复习`}</span></div>
        <button class="tb-x small" data-off="${esc(t.k)}">${off ? "放回" : "移出"}</button></div>`;
    }).join("") || `<div class="empty">${all.length ? "没有符合条件的术语。" : "还没有术语。AI 模式学习时，点术语旁边的 ＋，或者点日文里的词再点「＋ 加入复习」，就会出现在这里。"}</div>`;
    $("#tbList").classList.toggle("hide", hide);
    $("#tbGo").disabled = !xs.some((t) => !gone.has(t.k));
  };
  $("#tbTabs").onclick = (e) => { const b = e.target.closest("[data-st]"); if (b) { st = b.dataset.st; gone.clear(); draw(); } };
  for (const s of ["#tbS", "#tbO"]) if ($(s)) $(s).onchange = draw;
  $("#tbQ").oninput = draw;
  $("#tbHide").onclick = (e) => { hide = !hide; e.target.textContent = hide ? "显示读音和意思" : "遮住读音和意思"; draw(); };
  $("#tbList").onclick = (e) => {
    const s = e.target.closest("[data-say]"), o = e.target.closest("[data-off]");
    if (s) speak(s.dataset.say, { rate: 0.8 });
    else if (o) {
      const k = o.dataset.off, v = srev()[k];
      if (gone.has(k)) { delete v.off; gone.delete(k); X.save(); } else { dropTerm(v.ja); gone.add(k); }
      draw();
    } else if (hide) e.target.closest(".tb-row")?.classList.toggle("show");
  };
  // 过一遍：练现在列出来的。只有「忘了」会改安排（明天复习），免得提前练把间隔越拉越长
  $("#tbGo").onclick = () => {
    const xs = list().filter((t) => !gone.has(t.k)).sort(() => Math.random() - 0.5), D = $("#tbDrill");
    D.innerHTML = `<div class="st"><div class="rv-head"><span class="muted small">练习现在列出的 ${xs.length} 个。选「忘了」的明天会再复习，其他的安排不变</span><button class="link small" data-end>结束</button></div><div data-card></div></div>`;
    $("#tbList").hidden = true;
    const end = () => { D.innerHTML = ""; $("#tbList").hidden = false; draw(); };
    D.querySelector("[data-end]").onclick = end;
    drill(D.querySelector("[data-card]"), xs, { onDone: () => { end(); X.toast("过完一遍了"); }, onGrade(t, g) {
      const v = srev()[t.k]; if (!v || g) return;
      v.iv = 1; v.due = v.due && v.due <= X.today() ? v.due : addDays(1); v.at = Date.now(); X.save();
    } });
  };
  draw();
}
