// 法律术语的记忆：每讲约 60 个术语，只看一遍记不住（2026-12-22）。
//   ② 听读日语 一开头先「过一遍」：看词 → 自己说读音和意思 → 对照。说「认识」的不再打扰，「没记住」的进复习。
//   复习：到期的术语每 10 个合成 1 条，一天最多 2 条（20 个），算在「每天最多 15 条 / 15 分钟」里，不另外加量。
// 不判断哪个术语重要：全部列出来，由学习者自己点。释义和读音来自讲次脚本（terms）。
// 术语本（#/terms）：所有讲的全部术语汇总成一张表，加入复习、筛选、过一遍、移出都在这里（2026-12-27）。
// 记录：S.srev["讲id#t:术语"] = {ja, yomi, zh, note, ex, due, iv, n, add:加入时间, off:true=已移出, known:true=在术语本里说过「认识」（同时 off）}；移出只做标记不删键，不然同步合并时会从云端回来；S.study[讲id].tk = [认识的术语…]
import { speak } from "./speak.js?v=664c9675aa";
import { LECTURES, LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=664c9675aa";
import { loadStudy } from "./store.js?v=664c9675aa";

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
export function addTerm(id, t) { const k = findKey(t.ja) || termKey(id, t.ja); const { off, known, ...old } = srev()[k] || { n: 0 }; srev()[k] = { ...old, ...t, due: addDays(1), iv: 1, add: off || !old.add ? Date.now() : old.add }; X.save(); }
export function dropTerm(ja) { const e = `#t:${ja}`; for (const [k, v] of Object.entries(srev())) if (k.endsWith(e)) v.off = true; X.save(); }
// 点 ＋ / ✓ 用：加入或移出，并告诉人去哪里看
export function toggleTerm(id, t) {
  if (hasTerm(t.ja)) { dropTerm(t.ja); X.toast("已移出术语本"); }
  else { addTerm(id, t); X.toast(`已加入术语本（共 ${allTerms().length} 个），在顶栏「术语」里看`, 2600); }
}
// 点词「＋ 加入复习」用
export const bookOf = (id) => ({ has: hasTerm, toggle: (t) => toggleTerm(id, t) });

// 说过「认识」的词：过术语时记在 S.study[讲id].tk，术语本里记在 srev 的 known
const knownSet = () => new Set([...Object.values(X.state().study || {}).flatMap((v) => v?.tk || []), ...Object.values(srev()).filter((v) => v.known).map((v) => v.ja)]);
// 这一讲的术语（按出现顺序去重）；known = 以前的讲里已经说过「认识」、或已经在复习里的
export function lectureTerms(id, doc) {
  const seen = new Set(), out = [], known = knownSet();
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
// two = true：第一遍过术语用，不是背单词，不翻卡：读音和意思直接显示，选「进复习 / 认识 / 再听」
// 快捷键：1、2（、3）= 各档，R = 再听；要翻卡的（复习）空格 = 看答案
export function drill(box, list, { two = false, onGrade, onDone, title = "" }) {
  const { esc } = X; let i = 0, open = two;
  const G = two ? [["0", "进复习"], ["2", "认识"]] : [["0", "忘了"], ["1", "模糊"], ["2", "记得"]];
  const draw = () => {
    if (!box.isConnected) return off();
    if (i >= list.length) { off(); return onDone(); }
    const t = list[i];
    box.innerHTML = `<div class="tm-card"><div class="muted small">${title}第 ${i + 1} / ${list.length} 个</div>
      <div class="tm-w" lang="ja">${esc(t.ja)}</div>
      ${open ? `<div class="tm-a"><b lang="ja">${esc(t.yomi || "")}</b><span>${esc(t.zh || "（没有释义）")}</span></div>${t.note ? `<div class="small">${esc(t.note)}</div>` : ""}${t.ex ? `<div class="small muted" lang="ja">${esc(t.ex)}</div>` : ""}
        <div class="st-btns">${G.map(([g, n], x) => `<button data-tg="${g}" class="${two && g === "2" ? "act" : ""}">${n} <kbd>${x + 1}</kbd></button>`).join("")}<button data-ts>▶ 再听 <kbd>R</kbd></button></div>`
        : `<div class="muted small">先说出读音和意思，再对照</div><div class="st-btns"><button class="act" data-to>看答案 <kbd>空格</kbd></button><button data-ts>▶ 听读音 <kbd>R</kbd></button></div>`}</div>`;
    box.querySelector("[data-to]")?.addEventListener("click", show);
    box.querySelector("[data-ts]").onclick = () => speak(t.ja, { rate: 0.8 });
    box.querySelectorAll("[data-tg]").forEach((b) => (b.onclick = () => grade(+b.dataset.tg)));
  };
  const show = () => { open = true; draw(); speak(list[i].ja, { rate: 0.8 }); };
  const grade = (g) => { onGrade(list[i], g); i++; open = two; draw(); if (two && i < list.length) speak(list[i].ja, { rate: 0.8 }); };
  const key = (e) => {
    if (!box.isConnected) return off();
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "KeyR") { e.preventDefault(); e.stopPropagation(); if (!e.repeat) speak(list[i].ja, { rate: 0.8 }); }
    else if (two && e.key === " ") { e.preventDefault(); e.stopPropagation(); }
    else if (!open && (e.key === " " || e.key === "Enter")) { e.preventDefault(); e.stopPropagation(); show(); }
    else if (open && G[+e.key - 1]) { e.preventDefault(); e.stopPropagation(); grade(+G[+e.key - 1][0]); }
  };
  const off = () => document.removeEventListener("keydown", key, true);
  document.addEventListener("keydown", key, true);
  X.onLeave(off);
  draw();
  if (two && list.length) speak(list[0].ja, { rate: 0.8 });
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
// 所有讲的术语（data/study 里有脚本的讲），按科目・讲次顺序；同一个词只留一条，lecs = 出现过的讲
async function lectureAll() {
  const have = new Set(X.inv().study || []), ids = LECTURES.map((l) => l.id).filter((id) => have.has(id)), docs = {};
  let next = 0, fail = 0;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < ids.length) { const id = ids[next++]; try { docs[id] = await loadStudy(id); } catch { fail++; } } }));
  const by = new Map();
  for (const id of ids) for (const t of lectureTerms(id, docs[id])) { const o = by.get(t.ja); if (o) o.lecs.push(id); else by.set(t.ja, { ja: t.ja, yomi: t.yomi, zh: t.zh, lecs: [id] }); }
  return { by, n: ids.length - fail, fail };
}
export async function viewTerms() {
  const { app, $, esc } = X;
  let st = "", hide = false;
  const keep = new Set(); // 在当前分类里刚点过、已经不属于这一类的：留在原位，可以马上改回来
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/">← 今天</a><h1>术语本</h1><span class="muted small" id="tbN">正在汇总各讲的术语…</span></div>
    <div class="tabs" id="tbTabs"></div>
    <div class="row search-f tb-f"><select id="tbS" aria-label="科目"></select>
      <select id="tbO" aria-label="排序"><option value="lec">按讲次</option><option value="yomi">按五十音</option><option value="new">最近加入的在前</option></select><input id="tbQ" placeholder="筛选：日文、假名、中文">
      <button id="tbHide">遮住读音和意思</button><button class="act" id="tbGo">过一遍</button></div>
    <div id="tbDrill"></div><div id="tbList"></div>`;
  const page = $("#tbList");
  const { by, n: nLec, fail } = await lectureAll();
  if (!page.isConnected) return;
  // 合成一张表：讲义术语 + 自己点词加进来的
  const rows = () => {
    const mine = new Map(allTerms().map((t) => [t.ja, t])), known = knownSet(), out = [];
    const st1 = (t, m) => m ? (!m.due ? "ok" : m.due <= X.today() ? "due" : "wait") : known.has(t.ja) ? "ok" : "new";
    for (const t of by.values()) { const m = mine.get(t.ja); out.push({ ...t, m, s: st1(t, m), yomi: t.yomi || m?.yomi || "" }); }
    for (const m of mine.values()) if (!by.has(m.ja)) out.push({ ...m, m, s: st1(m, m), lecs: [m.k.split("#")[0]].filter((id) => LECTURE_BY_ID[id]) });
    for (const ja of keep) if (!by.has(ja) && !mine.has(ja)) { const v = srev()[findKey(ja)]; if (v) out.push({ ...v, s: "new", lecs: [findKey(ja).split("#")[0]].filter((id) => LECTURE_BY_ID[id]) }); }
    return out;
  };
  const TABS = [["", "全部", () => true], ["new", "还没过的", (t) => t.s === "new"], ["mine", "我加入的", (t) => !!t.m], ["due", "今天要复习", (t) => t.s === "due"], ["ok", "已认识", (t) => t.s === "ok"]];
  const list = (all) => {
    const sj = $("#tbS").value, q = $("#tbQ").value.trim(), f = TABS.find(([k]) => k === st)[2], o = $("#tbO").value;
    const xs = all.filter((t) => (f(t) || keep.has(t.ja)) && (!sj || t.lecs.some((id) => LECTURE_BY_ID[id].subject === sj)) && (!q || [t.ja, t.yomi, t.zh, t.note].some((x) => x?.includes(q))));
    if (o === "yomi") xs.sort((a, b) => (a.yomi || a.ja).localeCompare(b.yomi || b.ja, "ja"));
    if (o === "new") xs.sort((a, b) => (b.m?.add || b.m?.t || 0) - (a.m?.add || a.m?.t || 0));
    return xs;
  };
  const all0 = rows(), sjs = [...new Set(all0.flatMap((t) => t.lecs.map((id) => LECTURE_BY_ID[id].subject)))];
  $("#tbS").innerHTML = `<option value="">全部科目</option>${sjs.map((s) => `<option value="${s}">${esc(SUBJECT_BY_ID[s].title)}</option>`).join("")}`;
  $("#tbN").textContent = nLec ? `${nLec} 讲的术语都汇总在这里，重复的只算一个；以后新生成的讲次会自动加进来${fail ? `（有 ${fail} 讲没读到，刷新再试）` : ""}` : "现在只有自己加入的：各讲的术语没读到（线上版要先填令牌）";
  const LAB = { new: "", due: "今天复习", ok: "已认识" };
  const draw = () => {
    const all = rows(), xs = list(all);
    $("#tbTabs").innerHTML = TABS.map(([k, name, f]) => `<button data-st="${k}" class="${k === st ? "on" : ""}">${name}（${all.filter(f).length}）</button>`).join("");
    page.innerHTML = xs.map((t) => {
      const l = LECTURE_BY_ID[t.lecs[0]], ex = t.m?.ex, note = t.m?.note || t.note;
      return `<div class="tb-row"><div class="tb-w"><button data-say="${esc(t.ja)}" lang="ja" title="点一下朗读">${esc(t.ja)}</button><i class="tb-h" lang="ja">${esc(t.yomi)}</i></div>
        <div class="tb-m"><div class="tb-h">${esc(t.zh || "（没有释义）")}${note ? `<div class="muted small">${esc(note)}</div>` : ""}</div>${ex ? `<div class="muted small" lang="ja">${esc(ex)}</div>` : ""}</div>
        <div class="tb-i small muted">${l ? `<span><a class="link" href="#/l/${l.id}" title="${esc(l.title)}">${esc(termFrom(l.id))}</a>${t.lecs.length > 1 ? `<span title="${esc(t.lecs.map(termFrom).join("、"))}"> 等 ${t.lecs.length} 讲</span>` : ""}</span>` : ""}<span class="${t.s === "due" ? "tb-due" : ""}">${t.s === "wait" ? `${+t.m.due.slice(5, 7)}月${+t.m.due.slice(8)}日复习` : LAB[t.s]}</span></div>
        <button class="tb-x small ${t.m ? "" : "add"}" data-tg1="${esc(t.ja)}">${t.m ? "移出" : "＋ 加入"}</button></div>`;
    }).join("") || `<div class="empty">${st === "mine" && !$("#tbQ").value ? "还没有加入的。点术语旁边的「＋ 加入」，就会进复习。" : "没有符合条件的术语。"}</div>`;
    page.classList.toggle("hide", hide);
    $("#tbGo").disabled = !xs.length; $("#tbGo").textContent = `过一遍（${xs.length}）`;
  };
  $("#tbTabs").onclick = (e) => { const b = e.target.closest("[data-st]"); if (b) { end(); st = b.dataset.st; keep.clear(); draw(); } };
  for (const s of ["#tbS", "#tbO"]) $(s).onchange = () => { end(); draw(); };
  $("#tbQ").oninput = () => { end(); draw(); };
  $("#tbHide").onclick = (e) => { hide = !hide; e.target.textContent = hide ? "显示读音和意思" : "遮住读音和意思"; draw(); };
  page.onclick = (e) => {
    const s = e.target.closest("[data-say]"), o = e.target.closest("[data-tg1]");
    if (s) speak(s.dataset.say, { rate: 0.8 });
    else if (o) {
      const ja = o.dataset.tg1, v = srev()[findKey(ja)];
      keep.add(ja);
      if (hasTerm(ja)) dropTerm(ja);
      else if (v && !v.known && v.due != null) { delete v.off; X.save(); } // 刚移出又放回：复习安排照旧
      else { const t = by.get(ja) || v; addTerm(t.lecs?.[0] || findKey(ja).split("#")[0], { ja, yomi: t.yomi, zh: t.zh }); }
      draw();
    } else if (hide && !e.target.closest("a")) e.target.closest(".tb-row")?.classList.toggle("show");
  };
  // 过一遍：现在列出来的。「进复习」= 明天复习；「认识」= 没加入的记成已认识，已经在复习里的安排不变
  const end = () => { $("#tbDrill").innerHTML = ""; page.hidden = false; };
  $("#tbGo").onclick = () => {
    const xs = list(rows()), D = $("#tbDrill");
    $("#tbGo").blur(); page.hidden = true;
    D.innerHTML = `<div class="st"><div class="rv-head"><span class="muted small">随时可以停，选过的都会记住</span><button class="link small" data-end>回到总表</button></div><div data-card></div></div>`;
    D.querySelector("[data-end]").onclick = () => { end(); draw(); };
    drill(D.querySelector("[data-card]"), xs, { two: true, onDone: () => { end(); draw(); X.toast("过完一遍了"); }, onGrade(t, g) {
      const id = t.lecs[0] || "";
      if (!g) { if (t.s !== "due") addTerm(id, { ja: t.ja, yomi: t.yomi, zh: t.zh }); }
      else if (!hasTerm(t.ja)) { const k = findKey(t.ja) || termKey(id, t.ja); srev()[k] = { ja: t.ja, yomi: t.yomi, zh: t.zh, due: "", iv: 0, n: 0, off: true, known: true }; X.save(); }
    } });
  };
  draw();
}
