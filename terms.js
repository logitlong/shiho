// 法律术语的记忆：每讲约 60 个术语，只看一遍记不住（2026-12-22）。
//   ② 听读日语 一开头先「过一遍」：看词 → 自己说读音和意思 → 对照。说「认识」的不再打扰，「没记住」的进复习。
//   复习：到期的术语每 10 个合成 1 条，一天最多 2 条（20 个），算在「每天最多 15 条 / 15 分钟」里，不另外加量。
// 不判断哪个术语重要：全部列出来，由学习者自己点。释义和读音来自讲次脚本（terms）。
// 记录：S.srev["讲id#t:术语"] = {ja, yomi, zh, note, ex, due, iv, n}；S.study[讲id].tk = [认识的术语…]
import { speak } from "./speak.js?v=91266aca0f";
import { LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=91266aca0f";

let X;
export function initTerms(ctx) { X = ctx; }
export const GROUP = 10, MAX_GROUPS = 2;
const srev = () => (X.state().srev ||= {});
const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
export const isTerm = (k) => k.includes("#t:");
export const termKey = (id, ja) => `${id}#t:${ja}`;
// 同一个词可能在别的讲里已经加过：按词找
const findKey = (ja) => { const e = `#t:${ja}`; return Object.keys(srev()).find((k) => k.endsWith(e)); };
export const hasTerm = (ja) => !!findKey(ja);
export function addTerm(id, t) { const k = findKey(t.ja) || termKey(id, t.ja); srev()[k] = { ...(srev()[k] || { n: 0 }), ...t, due: addDays(1), iv: 1 }; X.save(); }
export function dropTerm(ja) { const k = findKey(ja); if (k) { delete srev()[k]; X.save(); } }
// 点词「＋ 加入复习」用
export const bookOf = (id) => ({ has: hasTerm, toggle: (t) => (hasTerm(t.ja) ? dropTerm(t.ja) : addTerm(id, t)) });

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
  return Object.entries(srev()).filter(([k, v]) => isTerm(k) && v.due && v.due <= t).sort((a, b) => a[1].due.localeCompare(b[1].due)).map(([k]) => k);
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
