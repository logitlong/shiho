// 未修・逻辑：JLF 统一适性试验 2010 公开真题（tools/mishu-import-logic.py 导入；正解 = JLF 公布的正解一览）。
// 4 题型分桶 deduct/induct/rule/short；限时作答；択一程序判分，第 4 部短文论述走 /api/mishu/logic-check（Opus 中档）；
// 答错按 L1–L4 归因（学习者自己选，AI 只给建议）并入 mrev。不让 AI 出题。
import { linkLaws } from "./laws.js?v=091ff091e1";

let X, H;
export function initMishuLogic(ctx, h) { X = ctx; H = h; }
const BUCKETS = [["deduct", "演绎推理"], ["induct", "归纳・论证评估"], ["rule", "规则推理（分析）"], ["short", "长文读解・短文论述"]];
const rec = (qid) => H.coll("mlogic")[`m:q:${qid}`];
const qTitle = (q) => q.title || `${String(q.partName || "").split(" ")[0]} 問題${q.n}${q.sub ? `（${q.sub}）` : ""}`;
const CIRC = ["", "①", "②", "③", "④", "⑤", "⑥"];

// 控制台「下一个」：今天还没做的、按题号顺序第一道（先做没做过的；错题靠复习回来）
export function logicNext(B) {
  const it = (B.logic || []).find((x) => !rec(x.id)?.n);
  return it && { href: `#/m/logic/${it.id}?go=1`, label: it.title || it.id };
}

export async function viewLogic(qid) {
  if (qid) return viewQ(qid.split("?")[0], /[?&]go=1/.test(location.hash), /[?&]rev=1/.test(location.hash));
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>逻辑</h1><span class="muted small">只用公开真题：JLF 法科大学院统一适性试验（2010 年问题册子 + 官方正解一览）</span></div><div class="m-mask">选修补充：日大的笔试没有逻辑选择题；筑波令和 9 起有 1 题逻辑・分析题，但还没有官方样题。这里的 JLF 统一适性试验 2018 年起已停办、形式也不同，只适合在读写主线之余练「前提・结论・必要／充分」的思路。</div><div id="ml"><div class="muted">载入中…</div></div>`;
  const box = X.$("#ml");
  let B; try { B = await H.boot(); } catch { box.innerHTML = H.needLocal("逻辑真题"); return; }
  const tab = X.pref.get("mlogicTab", "deduct");
  const items = B.logic || [];
  const st = (b) => { const xs = items.filter((x) => x.bucket === b), r = xs.map((x) => rec(x.id)).filter((v) => v?.n); return { all: xs.length, tried: r.length, ok: r.filter((v) => v.last === true).length }; };
  const tags = {}; for (const v of Object.values(H.coll("mlogic"))) if (v?.tag) tags[v.tag] = (tags[v.tag] || 0) + 1;
  const rep = B.logicReport;
  box.innerHTML = `
    <div class="m-buckets">${BUCKETS.map(([k, n]) => { const s = st(k); return `<button class="m-bucket ${k === tab ? "on" : ""}" data-b="${k}"><b>${n}</b><span>${s.tried}/${s.all} 做过 · 对 ${s.ok}</span></button>`; }).join("")}</div>
    <div class="muted small m-tags">错因归档：${Object.entries(H.L4).map(([k, v]) => `<span class="tag">${k} ${v} · ${tags[k] || 0}</span>`).join(" ")}</div>
    <div class="m-list">${items.filter((x) => x.bucket === tab).map((x) => { const r = rec(x.id); return `<a class="tc-row" href="#/m/logic/${x.id}"><span>${esc(x.title || x.id)}<span class="muted small"> · ${x.type === "essay" ? "论述" : "択一"} · ${x.minutes} 分</span></span>
      <span class="${!r?.n ? "" : r.last ? "tc-ok" : "tc-warn"}">${!r?.n ? "未做" : r.last === true ? "✓ 对" : r.last === false ? `✗ ${r.tag || ""}` : `${r.score ?? "已交"}`}</span></a>`; }).join("") || `<div class="muted">这个题型没有公开真题。</div>`}</div>
    ${rep ? `<details class="card m-rep"><summary>资料来源与缺口（如实记录）</summary><ul>${(rep.checked || []).map((c) => `<li class="${c.kind === "dead" ? "muted" : ""}">${c.kind === "dead" ? "✗" : "✓"} ${esc(c.msg)}<br><span class="small muted">${esc(c.url)}</span></li>`).join("")}</ul></details>` : ""}`;
  box.querySelectorAll("[data-b]").forEach((b) => (b.onclick = () => { X.pref.set("mlogicTab", b.dataset.b); viewLogic(); }));
}

async function viewQ(qid, fromGo, fromRev) {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/m/logic">← 逻辑</a><h1 id="mqT">…</h1><span class="m-timer" id="mqTm"></span></div><div class="study-ai" id="mq"></div>`;
  const box = X.$("#mq");
  let q; try { q = await H.api(`/api/mishu/logic/${qid}`); } catch { box.innerHTML = H.needLocal("逻辑真题"); return; }
  if (!q || q.error) { box.innerHTML = `<div class="empty">没有这道题。</div>`; return; }
  X.$("#mqT").textContent = qTitle(q);
  const t0 = Date.now(), lim = (+q.minutes || 2) * 60;
  const tm = X.$("#mqTm");
  const timer = setInterval(() => {
    const s = Math.round((Date.now() - t0) / 1000);
    tm.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} / ${q.minutes} 分`;
    tm.classList.toggle("over", s > lim);
  }, 500);
  X.onLeave(() => clearInterval(timer));
  const para = (s) => esc(s).split("\n").map((l) => `<p>${l}</p>`).join("");
  const imgs = (q.img || []).map((f) => `<a href="#" data-img="${esc(f)}" class="link small">原卷第 ${f.match(/p(\d+)/)?.[1]} 页</a>`).join(" ");
  box.innerHTML = `<div class="st m-q">
    <div class="muted small">${esc(q.exam)} · ${esc(q.partName)} · ${esc(q.bucketWhy || "")} ${imgs ? `· ${imgs}` : ""}</div>
    ${q.context ? `<div class="m-ctx" lang="ja">${para(q.context)}</div>` : ""}
    <div class="q" lang="ja">${para(q.stem)}</div>
    ${q.type === "choice" ? `<div class="m-choices" lang="ja">${q.choices.map((c, i) => `<button class="m-ch" data-c="${i + 1}"><b>${i + 1}</b> ${esc(c)}</button>`).join("")}</div>`
      : `<textarea class="st-in m-essay" lang="ja" rows="12" placeholder="在这里作答（である体）"></textarea><div class="st-btns"><span class="muted small" id="mqCnt">0 字</span><span class="sp"></span><button class="act" data-sub>提交 AI 批改</button></div>`}
    <div class="slot"></div></div>`;
  box.querySelectorAll("[data-img]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); window.open(H.imgUrl(a.dataset.img), "_blank"); }));
  linkLaws(box);
  const done = () => {
    clearInterval(timer); H.tick("logic", fromRev ? 0 : 1);
    box.insertAdjacentHTML("beforeend", `<div class="st-btns">${fromGo ? `<a class="act" href="#/m/go">继续今天 →</a>` : ""}${fromRev ? `<a class="act" href="#/m/review">回复习 →</a>` : ""}<a class="link" href="#/m/logic">回题目列表</a></div>`);
  };
  const tagPick = (r, suggest = []) => `<div class="m-tagpick"><span class="muted small">这道错在哪？（自己判断，归档进薄弱点）</span>${Object.entries(H.L4).map(([k, v]) => `<button data-tag="${k}" class="${suggest.includes(k) ? "sug" : ""}">${k} ${v}</button>`).join("")}</div>`;
  const R = (H.coll("mlogic")[`m:q:${qid}`] ||= {});
  if (q.type === "choice") {
    box.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => {
      const pick = +b.dataset.c, ans = +q.ans, right = pick === ans, sec = Math.round((Date.now() - t0) / 1000);
      box.querySelectorAll("[data-c]").forEach((x) => { x.disabled = true; x.classList.toggle("right", +x.dataset.c === ans); x.classList.toggle("wrong", x === b && !right); });
      Object.assign(R, { n: (R.n || 0) + 1, ok: (R.ok || 0) + (right ? 1 : 0), last: right, pick, sec, at: Date.now() });
      if (right) delete R.tag;
     
      const slot = box.querySelector(".slot");
      slot.innerHTML = `<div class="why"><b>${right ? "正解" : "不正解"}</b>　官方正解：${ans}（${sec} 秒${sec > lim ? "，超时" : ""}）<div class="muted small">正解出处：${esc(q.ansSrc || "")}。JLF 没有公布逐题解说，这里不让 AI 编解说；想不通可以在复习里重做。</div></div>
        ${right ? "" : tagPick(R)}`;
      if (!right) slot.querySelectorAll("[data-tag]").forEach((t) => (t.onclick = () => {
        R.tag = t.dataset.tag;
        H.addRev("logic", qid, { title: qTitle(q), tag: R.tag, pick });
        slot.querySelector(".m-tagpick").innerHTML = `<span class="muted small">已归档：${R.tag} ${H.L4[R.tag]}，明天复习时重做。</span>`;
        X.save();
      }));
      X.save(); done();
    }));
  } else {
    const ta = box.querySelector("textarea"), cnt = X.$("#mqCnt");
    ta.value = R.draft || "";
    ta.oninput = () => { cnt.textContent = `${[...ta.value.replace(/\s/g, "")].length} 字`; R.draft = ta.value; X.save(); };
    ta.oninput();
    box.querySelector("[data-sub]").onclick = async (e) => {
      if (!ta.value.trim()) return;
      e.target.disabled = true; e.target.textContent = "AI 批改中（约 1 分钟）…";
      try {
        const g = await H.api("/api/mishu/logic-check", { qid, answer: ta.value });
        Object.assign(R, { n: (R.n || 0) + 1, last: null, score: g.score, sec: Math.round((Date.now() - t0) / 1000), at: Date.now(), grade: g });
        X.save();
        const slot = box.querySelector(".slot");
        slot.innerHTML = `<div class="why"><b>${g.score ?? "?"} 分</b><table class="m-rub">${(g.rubric || []).map((r) => `<tr><td>${esc(r.k)}</td><td>${"●".repeat(+r.s || 0)}${"○".repeat(5 - (+r.s || 0))}</td><td>${esc(r.c)}</td></tr>`).join("")}</table><p>${esc(g.zh || "")}</p>
          <div class="muted small">采点参考：JLF 2003 年公布的「表现力」一般采点观点（不是这道题专用的标准）；JLF 没公布本题模范答案。</div></div>${tagPick(R, g.tags || [])}`;
        slot.querySelectorAll("[data-tag]").forEach((t) => (t.onclick = () => {
          R.tag = t.dataset.tag;
          H.addRev("logic", qid, { title: qTitle(q), tag: R.tag });
          slot.querySelector(".m-tagpick").innerHTML = `<span class="muted small">已归档：${R.tag} ${H.L4[R.tag]}。</span>`; X.save();
        }));
        done();
      } catch (err) { e.target.disabled = false; e.target.textContent = "提交 AI 批改"; X.toast("出错了：" + (err.message || err), 3000); }
    };
  }
}
