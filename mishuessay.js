// 未修・小论文：公开真题 4 阶工坊
//   ① 句号溯源解剖伴读（tools/mishu-essay-gen.mjs：Opus 生成 + Gemini Neon 复核；课题文被著作权遮蔽的只解剖设问・出典・趣旨）+ Edge TTS
//   ② 控字要約批改（/api/mishu/essay-summary）
//   ③ 4 格骨架 + CBT 字数计 / 手写拍照上传（/api/mishu/essay-answer）
//   ④ GRADERS 并行 6 维批改（Claude Opus 5.5 high + Gemini Neon high），自动抽 ≤3 条表达改写卡进 mrev
// 真题伴读每周 1–2 道（服务端也有上限），不批量生成。
import { speak, stopSpeak } from "./speak.js?v=91266aca0f";
import { linkLaws } from "./laws.js?v=91266aca0f";

let X, H;
export function initMishuEssay(ctx, h) { X = ctx; H = h; }
const rec = (eid) => (H.coll("messay")[`m:e:${eid}`] ||= { stage: 0 });
const peek = (eid) => H.coll("messay")[`m:e:${eid}`];
const SCH = { tsukuba: "筑波", nichidai: "日大", meiji: "明治" };
const cnt = (s) => [...String(s || "").replace(/\s/g, "")].length;

export function essayNext(B) {
  const e = (B.essays || []).filter((x) => (B.guides || []).includes(x.id)).find((x) => (peek(x.id)?.stage || 0) < 4);
  if (!e) return null;
  const st = peek(e.id)?.stage || 0;
  return { href: `#/m/essay/${e.id}?go=1`, label: `${e.title} · ${["① 解剖", "② 要約", "③ 作答", "④ 批改"][Math.min(st, 3)]}` };
}

export async function viewEssay(eid) {
  if (eid) return viewOne(eid.split("?")[0], /[?&]go=1/.test(location.hash));
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>真题</h1><span class="muted small">只用学校公开的过去问与出题趣旨。读写阶梯 L4・L5 在这里做；伴读每周生成 1–2 道</span></div><div id="me"><div class="muted">载入中…</div></div>`;
  const box = X.$("#me");
  let B; try { B = await H.boot(true); } catch { box.innerHTML = H.needLocal("小论文真题"); return; }
  const by = {};
  for (const e of B.essays) (by[e.school] ||= []).push(e);
  const all = B.essays.length, open = B.essays.filter((x) => !x.masked).length;
  // 只有日大・筑波默认展开；其他各校折叠（读写阶梯从全部「课题文公开」的题里取材）
  box.innerHTML = `<div class="muted small" style="margin:0 0 10px">共 ${Object.keys(by).length} 校 ${all} 题，课题文公开 ${open} 题（读写阶梯从这些里取材）；遮蔽的题只有设问＋出典，可练构思和出题趣旨</div>` +
    Object.entries(by).map(([s, xs]) => `<details class="card m-sch" ${/^(nichidai|tsukuba)$/.test(s) ? "open" : ""}><summary><b>${esc(xs[0].schoolName)}</b><span class="muted small"> ${xs.length} 题 · 课题文公开 ${xs.filter((x) => !x.masked).length} · 有趣旨 ${xs.filter((x) => x.hasKey).length}</span></summary>
    ${xs.sort((a, b) => b.year - a.year || String(a.round).localeCompare(String(b.round))).map((e) => {
      const r = peek(e.id), g = B.guides.includes(e.id);
      return `<a class="tc-row" href="#/m/essay/${e.id}"><span>${esc(e.title)}<span class="muted small">${e.masked ? " · 课题文非公开" : ""}${e.hasKey ? " · 有趣旨" : ""}${e.ocr ? " · OCR" : ""}</span></span>
        <span class="${r?.stage >= 4 ? "tc-ok" : g ? "" : "muted"}">${r?.stage >= 4 ? "✓ 4 阶走完" : g ? `伴读就绪${r?.stage ? ` · 到第 ${Math.min(r.stage + 1, 4)} 阶` : ""}` : "未生成伴读"}</span></a>`;
    }).join("")}</details>`).join("") +
    `<details class="card m-rep"><summary>抓取记录（缺失・遮蔽如实列出）</summary><ul>${(B.essayLog || []).map((l) => `<li>${esc(typeof l === "string" ? l : l.msg || JSON.stringify(l))}</li>`).join("")}</ul></details>`;
}

// ---------- 题目排版：PDF 抽出来的文字每行都断开，按人读的习惯重排 ----------
// 规则（纯程序，不改字）：上一行没以句末符号结尾、这一行也不是编号/标题开头 → 接到上一行；短而没有句末符号的行当小标题
const END = /[。」』）)？！?!：:]$/;
const START = /^([（(]?[0-9０-９一二三四五六七八九十]+[)）.．、]|[①-⑳]|問|設問|【|［|\[|・|※|注[0-9０-９（(]|出典|〔|─|―|●|◆|■)/;
function reflow(text) {
  const L = String(text || "").replace(/\f/g, "\n").split("\n").map((x) => x.replace(/\s+$/, "").replace(/^[\s　]+/, "")).filter(Boolean);
  const out = [];
  for (const l of L) {
    const p = out[out.length - 1];
    if (p && !END.test(p) && !START.test(l) && [...p].length >= 18) out[out.length - 1] = p + l;
    else out.push(l);
  }
  return out;
}
function prettyHtml(text) {
  return reflow(text).map((l) => (!END.test(l) && [...l].length < 24 ? `<h4 class="m-ph">${X.esc(l)}</h4>` : `<p>${X.esc(l)}</p>`)).join("");
}
// 课题文公开的题：用读写阶梯同一份整理结果（AI 只标哪几行是课题文/设问，段落由程序切），封面注意事项去掉
function structuredHtml(S) {
  const paras = S.paras.map((p) => {
    const t = S.sents.slice(p.s[0], p.s[1] + 1).map((x) => x.t).join("");
    return p.k === "h" || (p.chars < 24 && !END.test(t)) ? `<h4 class="m-ph">${X.esc(t)}</h4>` : `<p>${X.esc(t)}</p>`;
  }).join("");
  const asks = (S.asks || []).map((a) => `<div class="m-ask"><b>${X.esc(a.label)}</b>${a.limit ? `<span class="tag">${a.limit} 字以内</span>` : ""}<div lang="ja">${X.esc(a.text)}</div></div>`).join("");
  return `${asks ? `<div class="m-asks"><div class="muted small">设问</div>${asks}</div>` : ""}<div class="muted small" style="margin-top:12px">课题文（${S.chars} 字）</div><div class="m-src long" lang="ja">${paras}</div>`;
}

// 考卷排版：AI 只标了每行的类型（tools/mishu-server.mjs essayLayout），文字是 PDF 原文
function layoutHtml(L) {
  const e = X.esc, front = L.blocks.filter((b) => b.type === "front");
  // 设问・指示・课题文里 PDF 的折行再接一次（规则同 reflow，不改字）
  const merge = (ps) => ps.reduce((o, t) => { const p = o[o.length - 1]; if (p && !END.test(p) && !START.test(t) && !/^[（(]?(設問|問)/.test(t) && [...p].length >= 18) o[o.length - 1] = p + t; else o.push(t); return o; }, []);
  const body = L.blocks.filter((b) => b.type !== "front").map((b) => {
    const ps = (["ask", "instruction", "passage"].includes(b.type) ? merge(b.paras) : b.paras).map((t) => `<p>${e(t)}</p>`).join("");
    if (b.type === "heading") return `<div class="m-ex-h">${b.paras.map(e).join(" ")}</div>`;
    if (b.type === "instruction") return `<div class="m-ex-ins">${ps}</div>`;
    if (b.type === "passage") return `<div class="m-ex-pass">${ps}</div>`;
    if (b.type === "ask") return `<div class="m-ex-ask">${b.limit ? `<span class="tag">${b.limit} 字以内</span>` : ""}${ps}</div>`;
    if (b.type === "source") return `<div class="m-ex-src">${ps}</div>`;
    if (b.type === "omitted") return `<div class="m-ex-omit">${ps}</div>`;
    return `<div class="m-ex-note">${ps}</div>`;
  }).join("");
  return `${front.length ? `<details class="m-ex-front"><summary>封面・注意事项</summary>${front.map((b) => b.paras.map((t) => `<p>${e(t)}</p>`).join("")).join("")}</details>` : ""}<div class="m-exam" lang="ja">${body}</div>`;
}

async function viewOne(eid, fromGo) {
  const { app, esc } = X;
  app.innerHTML = `<div class="toc-head"><a class="link" href="#/m/essay">← 真题</a><h1 id="meT">…</h1></div><div class="study-ai" id="meo"><div class="muted">载入中…</div></div>`;
  const box = X.$("#meo");
  let E, G;
  try { [E, G] = await Promise.all([H.api(`/api/mishu/essay/${eid}`), H.api(`/api/mishu/eguide/${eid}`)]); } catch { box.innerHTML = H.needLocal("小论文真题"); return; }
  if (!E || E.error) { box.innerHTML = `<div class="empty">没有这道题。</div>`; return; }
  X.onLeave(() => stopSpeak());
  X.$("#meT").textContent = E.title;
  const R = rec(eid);
  const tabs = ["① 解剖伴读", "② 控字要約", "③ 骨架・作答", "④ 双 AI 批改"];
  const asks = G?.asks || [];
  const render = (s) => {
    X.pref.set(`messay.tab.${eid}`, s);
    box.innerHTML = `<div class="m-tabs">${tabs.map((n, i) => `<button data-tab="${i}" class="${i === s ? "on" : ""}">${n}${(R.stage || 0) > i ? " ✓" : ""}</button>`).join("")}</div>
      ${E.masked ? `<div class="m-mask">🔒 ${esc(E.maskNote || "课题文因著作权没有公开")}</div>` : ""}${E.ocr ? `<div class="muted small">${esc(E.ocrNote)}</div>` : ""}<div id="meB"></div>`;
    box.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => render(+b.dataset.tab)));
    const body = X.$("#meB");
    [stageGuide, stageSum, stageWrite, stageGrade][s](body);
    linkLaws(body);
  };
  const advance = (n) => { if ((R.stage || 0) < n) { R.stage = n; H.tick("essay", 1); } else H.tick(); X.save(); };
  const nextBtn = (n) => `<div class="st-btns">${n < 4 ? `<button class="act" data-adv="${n}">完成这一阶，下一步 →</button>` : ""}${fromGo ? `<a class="link" href="#/m/go">继续今天 →</a>` : ""}</div>`;
  const bindAdv = (body) => body.querySelector("[data-adv]")?.addEventListener("click", (e) => { advance(+e.target.dataset.adv); render(+e.target.dataset.adv); });
  const q = (quotes = []) => quotes.map((x) => `<div class="ja-ref m-quote ${x.f === "k" ? "m-key" : ""}" lang="ja"><span class="m-sn">${x.f === "k" ? "趣旨 " : ""}${x.i[0] === x.i[1] ? x.i[0] : `${x.i[0]}–${x.i[1]}`}</span>${esc(x.ja)}</div>`).join("");
  const warn = (it) => it?.check ? `<div class="m-check">⚠ 核对未通过：${esc(it.check)}</div>` : "";
  const bindQ = (body) => body.querySelectorAll(".m-quote").forEach((el) => (el.onclick = () => speak(el.textContent.replace(/^(趣旨 )?\d+(–\d+)?/, ""))));

  function stageGuide(body) {
    const raw = `<details class="card" ${G ? "" : "open"}><summary>题目原文${E.masked ? "（学校只公开了设问和出典，课题文没公开）" : ""}</summary><div class="m-pretty" id="mePretty" data-eid="${esc(eid)}" lang="ja">${prettyHtml(E.text)}</div>
        <div class="small"><a class="link" href="${esc(E.url)}" target="_blank" rel="noopener">学校公开的 PDF</a>${E.ocr ? " · 扫描件 OCR，可能有错字" : ""}</div></details>
      ${E.key ? `<details class="card"><summary>出题趣旨・采点基准（学校公开）</summary><div class="m-pretty" lang="ja">${prettyHtml(E.key)}</div>${E.keyUrl ? `<div class="small"><a class="link" href="${esc(E.keyUrl)}" target="_blank" rel="noopener">PDF</a></div>` : ""}</details>` : ""}`;
    // 考卷排版（第一次打开某题约 20–40 秒，之后直接读缓存）；没好之前先显示按规则重排的原文
    const upgrade = () => {
      const el0 = X.$("#mePretty"); if (el0 && !el0.dataset.done) el0.insertAdjacentHTML("afterbegin", `<div class="muted small m-ex-wait">正在按考卷的样子重新排版（只做一次）…</div>`);
      H.api(`/api/mishu/essay-layout/${eid}`).then((L) => {
        const el = X.$("#mePretty"); if (!location.hash.includes(`/m/essay/${eid}`) || el?.dataset.eid !== eid) return;
        if (el && L?.blocks?.length) { el.dataset.done = 1; el.innerHTML = layoutHtml(L) + `<details class="m-ex-raw"><summary class="small muted">PDF 抽出来的原样全文</summary>${prettyHtml(E.text)}</details>`; }
      }).catch(() => { X.$(".m-ex-wait")?.remove(); });
    };
    setTimeout(upgrade, 0);
    if (!G) {
      body.innerHTML = `${raw}<div class="st"><b>这道题还没有解剖伴读。</b><div class="muted small">生成约 5–15 分钟（Opus 5.5 high 生成 + Gemini Neon high 逐项复核）。每周 1–2 道。</div>
        <div class="st-btns"><button class="act" data-gen>生成伴读</button><label class="small"><input type="checkbox" id="meForce"> 本周已满也仍然生成</label></div><div class="slot"></div></div>`;
      body.querySelector("[data-gen]").onclick = async (e) => {
        e.target.disabled = true; e.target.textContent = "生成中…（可以离开页面）";
        try {
          const job = await H.api("/api/mishu/eguide-gen", { eid, force: X.$("#meForce").checked });
          const poll = async () => {
            const j = await fetch(H.url(`/api/jobs/${job.id}`)).then((r) => r.json()).catch(() => null);
            if (!location.hash.includes(`/m/essay/${eid}`)) return;
            if (j?.status === "running") return setTimeout(poll, 15e3);
            if (j?.status === "done") return viewOne(eid, fromGo);
            body.querySelector(".slot").textContent = "失败：" + (j?.error || "服务器可能重启过"); e.target.disabled = false; e.target.textContent = "生成伴读";
          };
          setTimeout(poll, 15e3);
        } catch (err) { body.querySelector(".slot").textContent = err.message; e.target.disabled = false; e.target.textContent = "生成伴读"; }
      };
      return;
    }
    body.innerHTML = `<div class="muted small">每一条都标了出处句号（问题册子 / 出题趣旨），点日文朗读。核对：${esc(G.verified?.by || "")} · ${G.verified?.items || 0} 项${G.verified?.ng ? ` · ⚠ ${G.verified.ng} 项未通过` : " · 全部通过"}${G.verified?.fixed ? ` · 修正 ${G.verified.fixed} 项` : ""}</div>
      <div class="st">${warn(G.intro)}<b>全体像</b><div>${X.mdHtml(G.intro?.zh || "")}</div><details><summary class="small muted">出处</summary>${q(G.intro?.quotes)}</details></div>
      ${asks.map((a) => `<div class="st m-ask-e">${warn(a)}<div class="m-ask-h"><b>${esc(a.label)}</b><span class="tag">${esc(a.verb)}</span>${a.limit ? `<span class="tag">${a.limit} 字以内</span>` : ""}${a.points ? `<span class="tag">${a.points} 点</span>` : ""}</div>
        <div>${X.mdHtml(a.zh)}</div>${a.terms?.length ? `<div class="m-terms">${a.terms.map((t) => `<span class="tag" lang="ja">${esc(t.ja)}</span> ${esc(t.zh)}`).join("　")}</div>` : ""}
        <div class="m-skel">${(a.skeleton || []).map((s) => `<div><b lang="ja">${esc(s.slot)}</b><span class="muted small"> ≈${s.chars}字</span><div class="small">${esc(s.zh)}</div></div>`).join("")}</div>
        <details><summary class="small muted">出处</summary>${q(a.quotes)}</details></div>`).join("")}
      ${G.focus?.length ? `<div class="st"><b>采点者看什么（只来自出题趣旨）</b><ul>${G.focus.map((f) => `<li>${warn(f)}${esc(f.zh)}<details><summary class="small muted">出处</summary>${q(f.quotes)}</details></li>`).join("")}</ul></div>` : ""}
      ${G.source ? `<div class="st"><b>出典</b><div>${esc(G.source.zh)}</div></div>` : ""}
      ${G.passage?.length ? `<div class="st"><b>课题文讲解</b>${G.passage.map((p) => `<div class="m-say">${warn(p)}${X.mdHtml(p.zh)}<details><summary class="small muted">原文</summary>${q(p.quotes)}</details></div>`).join("")}</div>` : ""}
      ${G.read?.length ? `<div class="st"><b>核心段听读</b>${G.read.map((r) => `${warn(r)}${q(r.quotes)}<div class="small">${esc(r.zh)}<span class="muted"> · ${esc(r.why)}</span></div>`).join("")}</div>` : ""}
      ${raw}${nextBtn(1)}`;
    bindQ(body); bindAdv(body);
  }

  function askPicker(sel) {
    const opts = asks.length ? asks : [{ label: "全体", limit: null }];
    return `<select id="meAsk">${opts.map((a, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${esc(a.label)}${a.verb ? `（${esc(a.verb)}${a.limit ? ` · ${a.limit}字` : ""}）` : ""}</option>`).join("")}</select>`;
  }
  function stageSum(body) {
    const def = Math.max(0, asks.findIndex((a) => /要約|説明/.test(a.verb || "")));
    const sel = R.sum?.i ?? def, a = asks[sel] || {};
    body.innerHTML = `<div class="st"><div class="muted small">选一个要約 / 说明类设问，按字数限制写。${E.masked ? "课题文非公开：需要自己按出典找原书读过后再写；AI 只能对照设问和出题趣旨判断，判断不了的会直说。" : ""}</div>
      <div class="st-btns">${askPicker(sel)}</div>
      <textarea class="st-in" lang="ja" rows="9" id="meSum" placeholder="である体で書く">${esc(R.sum?.text || "")}</textarea>
      <div class="st-btns"><span id="meSumN" class="m-cnt"></span><span class="sp"></span><button class="act" data-sub>提交批改</button></div><div class="slot">${R.sum?.fb ? sumFb(R.sum.fb) : ""}</div></div>${nextBtn(2)}`;
    const ta = X.$("#meSum"), n = X.$("#meSumN");
    const upd = () => { const c = cnt(ta.value); n.textContent = `${c}${a.limit ? ` / ${a.limit}` : ""} 字`; n.classList.toggle("over", !!a.limit && c > a.limit); };
    ta.oninput = () => { (R.sum ||= {}).text = ta.value; R.sum.i = sel; upd(); X.save(); }; upd();
    X.$("#meAsk").onchange = (e) => { (R.sum ||= {}).i = +e.target.value; X.save(); render(1); };
    body.querySelector("[data-sub]").onclick = async (e) => {
      if (!ta.value.trim()) return;
      e.target.disabled = true; e.target.textContent = "AI 批改中…";
      try { const fb = await H.api("/api/mishu/essay-summary", { eid, ask: a.label, text: ta.value, limit: a.limit }); R.sum = { ...(R.sum || {}), fb, at: Date.now() }; H.tick(); X.save(); body.querySelector(".slot").innerHTML = sumFb(fb); }
      catch (err) { X.toast(err.message, 3000); }
      e.target.disabled = false; e.target.textContent = "提交批改";
    };
    bindAdv(body);
  }
  const sumFb = (f) => `<div class="why">${f.over ? `<b class="tc-warn">超字数</b> ` : ""}<span class="muted small">${f.chars ?? ""} 字</span>
    <ul>${(f.cover || []).map((c) => `<li class="${c.ok ? "ok" : "tc-warn"}">${c.ok ? "✓" : "✗"} <span lang="ja">${esc(c.point)}</span> — ${esc(c.zh)}</li>`).join("")}</ul>
    ${f.cut?.length ? `<div class="small">可删：${f.cut.map((x) => `<span lang="ja" class="tag">${esc(x)}</span>`).join(" ")}</div>` : ""}<p>${esc(f.zh || "")}</p>${f.limitNote ? `<div class="muted small">${esc(f.limitNote)}</div>` : ""}</div>`;

  function stageWrite(body) {
    const sel = R.write?.i ?? 0, a = asks[sel] || {};
    const slots = a.skeleton?.length ? a.skeleton : [{ slot: "結論", chars: 0, zh: "先亮明答案" }, { slot: "理由", chars: 0, zh: "" }, { slot: "具体", chars: 0, zh: "" }, { slot: "再結論", chars: 0, zh: "" }];
    const sk = (R.skel ||= {})[sel] ||= [];
    const mode = X.pref.get("messay.mode", "cbt");
    body.innerHTML = `<div class="st"><div class="st-btns">${askPicker(sel)}<span class="sp"></span><span class="m-timer" id="meTm"></span></div>
      <b>4 格骨架</b><span class="muted small">（先列要点，不算字数）</span>
      <div class="m-skel-in">${slots.map((s, i) => `<label><span lang="ja">${esc(s.slot)}</span>${s.chars ? `<span class="muted small"> ≈${s.chars}字</span>` : ""}<input data-sk="${i}" value="${esc(sk[i] || "")}" placeholder="${esc(s.zh || "")}"></label>`).join("")}</div>
      <div class="m-tabs small"><button data-mode="cbt" class="${mode === "cbt" ? "on" : ""}">CBT 打字</button><button data-mode="hand" class="${mode === "hand" ? "on" : ""}">手写拍照</button></div>
      ${mode === "cbt" ? `<textarea class="st-in" lang="ja" rows="14" id="meAns" placeholder="答案（である体）">${esc(R.write?.text || "")}</textarea><div class="st-btns"><span class="m-cnt" id="meAnsN"></span></div>`
        : `<input type="file" id="meImg" accept="image/*" multiple capture="environment"><div class="m-thumbs" id="meTh"></div><div class="muted small">按页顺序选照片（最多 12 张），批改时 AI 先逐字转写再批改。</div>`}
      <div class="st-btns"><button class="act" data-submit>交卷（存档，下一步批改）</button></div></div>`;
    X.$("#meAsk").onchange = (e) => { (R.write ||= {}).i = +e.target.value; X.save(); render(2); };
    body.querySelectorAll("[data-sk]").forEach((el) => (el.oninput = () => { sk[+el.dataset.sk] = el.value; X.save(); }));
    body.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => { X.pref.set("messay.mode", b.dataset.mode); render(2); }));
    const t0 = Date.now(), tm = X.$("#meTm"), iv = setInterval(() => { const s = Math.round((Date.now() - t0) / 1000); tm.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; }, 1000);
    X.onLeave(() => clearInterval(iv));
    let imgs = [];
    const ta = X.$("#meAns");
    if (ta) { const n = X.$("#meAnsN"); const upd = () => { const c = cnt(ta.value); n.textContent = `${c}${a.limit ? ` / ${a.limit}` : ""} 字`; n.classList.toggle("over", !!a.limit && c > a.limit); }; ta.oninput = () => { (R.write ||= {}).text = ta.value; R.write.i = sel; upd(); X.save(); }; upd(); }
    X.$("#meImg")?.addEventListener("change", async (e) => {
      imgs = await Promise.all([...e.target.files].slice(0, 12).map(shrink));
      X.$("#meTh").innerHTML = imgs.map((d) => `<img src="${d}">`).join("");
    });
    body.querySelector("[data-submit]").onclick = async (e) => {
      const memo = slots.map((s, i) => `${s.slot}：${sk[i] || ""}`).join("\n");
      const payload = { eid, ask: a.label || "全体", mode, memo, sec: Math.round((Date.now() - t0) / 1000), ...(mode === "cbt" ? { text: ta.value } : { images: imgs }) };
      if (mode === "cbt" ? !ta.value.trim() : !imgs.length) return X.toast(mode === "cbt" ? "答案是空的" : "还没选照片");
      e.target.disabled = true;
      try { const r = await H.api("/api/mishu/essay-answer", payload); (R.aids ||= []).push(r.id); if (R.write) R.write.text = ""; advance(3); X.toast("已存档"); render(3); }
      catch (err) { e.target.disabled = false; X.toast(err.message, 3000); }
    };
  }
  function shrink(file) {
    return new Promise((res) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, 1800 / Math.max(img.width, img.height)), c = document.createElement("canvas");
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", 0.85));
      };
      img.src = url;
    });
  }

  async function stageGrade(body) {
    body.innerHTML = `<div class="muted">载入答案…</div>`;
    const list = (await H.api("/api/mishu/essay-answer").catch(() => [])).filter((x) => x.eid === eid);
    if (!list.length) { body.innerHTML = `<div class="st">还没有交过答案。<div class="st-btns"><button class="act" data-tab-w>去第 ③ 阶作答 →</button></div></div>`; body.querySelector("[data-tab-w]").onclick = () => render(2); return; }
    const sel = X.pref.get(`messay.aid.${eid}`, list[0].id);
    const A = await H.api(`/api/mishu/essay-answer/${list.some((x) => x.id === sel) ? sel : list[0].id}`);
    const G6 = (g, k) => `<div class="m-grade"><h4>${k === "claude" ? "Claude Opus 5.5" : "Gemini Neon"} · <b>${g.score ?? "?"}</b> 分 ${esc(g.grade || "")}</h4>
      <table class="m-rub">${(g.rubric || []).map((r) => `<tr><td lang="ja">${esc(r.k)}</td><td>${"●".repeat(+r.s || 0)}${"○".repeat(Math.max(0, 5 - (+r.s || 0)))}</td><td>${esc(r.c)}</td></tr>`).join("")}</table>
      ${g.good?.length ? `<div class="small"><b>好</b> ${g.good.map(esc).join(" / ")}</div>` : ""}${g.bad?.length ? `<div class="small"><b>问题</b> ${g.bad.map(esc).join(" / ")}</div>` : ""}
      ${g.rewrites?.length ? `<div class="small"><b>表达改写（已进复习）</b>${g.rewrites.map((r) => `<div class="m-rw"><span lang="ja" class="del">${esc(r.quote)}</span> → <span lang="ja">${esc(r.better)}</span><div class="muted">${esc(r.zh || "")}</div></div>`).join("")}</div>` : ""}
      <p>${esc(g.zh || "")}</p>${g.transcript ? `<details><summary class="small">手写转写</summary><div lang="ja" class="small">${esc(g.transcript)}</div></details>` : ""}</div>`;
    // 改写卡自动进复习（每个 AI 最多 3 条，只加一次）
    for (const [k, g] of Object.entries(A.grades || {})) (g.rewrites || []).slice(0, 3).forEach((r, i) => {
      const id = `${A.id}-${k}-${i}`;
      if (!H.coll("mrev")[`m:r:rw:${id}`] && r.quote && r.better) H.addRev("rw", id, { quote: r.quote, better: r.better, zh: r.zh || "" });
    });
    body.innerHTML = `<div class="st"><div class="st-btns"><select id="meAid">${list.map((x) => `<option value="${x.id}" ${x.id === A.id ? "selected" : ""}>${new Date(x.created).toLocaleString()} · ${esc(x.ask || "")} · ${x.mode === "hand" ? `${x.pages} 页手写` : `${x.chars} 字`}${Object.keys(x.scores).length ? ` · ${Object.values(x.scores).join("/")} 分` : ""}</option>`).join("")}</select></div>
      ${A.mode === "hand" ? `<div class="m-thumbs">${A.images.map((f) => `<img src="${H.url(`/api/mishu/essay-img/${f}`)}">`).join("")}</div>` : `<details><summary class="small">我的答案（${cnt(A.text)} 字）</summary><div lang="ja" class="m-raw">${esc(A.text).replace(/\n/g, "<br>")}</div></details>`}
      ${A.memo ? `<div class="muted small">骨架：${esc(A.memo).replace(/\n/g, " ／ ")}</div>` : ""}
      ${A.grading ? `<div class="tc-warn">批改中（${(A.gradingWho || []).join(" + ")}），约 2–5 分钟，会自动刷新…</div>`
        : `<div class="st-btns"><label><input type="checkbox" data-ai="claude" checked> Claude Opus 5.5 high</label><label><input type="checkbox" data-ai="gemini" checked> Gemini Neon high</label><button class="act" data-grade>${A.grades ? "重新批改" : "开始批改"}</button></div>`}
      ${A.gradeError ? `<div class="tc-warn">${esc(A.gradeError)}</div>` : ""}${Object.values(A.gradeErrors || {}).map((x) => `<div class="tc-warn small">${esc(x)}</div>`).join("")}</div>
      <div class="m-grades">${Object.entries(A.grades || {}).map(([k, g]) => G6(g, k)).join("")}</div>
      <div class="st-btns">${A.grades ? `<button class="act" data-fin>这道题 4 阶完成 ✓</button>` : ""}${fromGo ? `<a class="link" href="#/m/go">继续今天 →</a>` : ""}</div>`;
    X.$("#meAid").onchange = (e) => { X.pref.set(`messay.aid.${eid}`, e.target.value); stageGrade(body); };
    body.querySelector("[data-grade]")?.addEventListener("click", async (e) => {
      const ai = [...body.querySelectorAll("[data-ai]:checked")].map((x) => x.dataset.ai);
      if (!ai.length) return X.toast("至少选一个 AI");
      e.target.disabled = true;
      try { await H.api(`/api/mishu/essay-answer/${A.id}/grade`, { ai }); stageGrade(body); } catch (err) { e.target.disabled = false; X.toast(err.message, 3000); }
    });
    body.querySelector("[data-fin]")?.addEventListener("click", () => { advance(4); X.toast("完成 ✓"); render(3); });
    if (A.grading) { const t = setTimeout(() => location.hash.includes(`/m/essay/${eid}`) && X.pref.get(`messay.tab.${eid}`) === 3 && stageGrade(body), 15e3); X.onLeave(() => clearTimeout(t)); }
  }
  render(Math.min(X.pref.get(`messay.tab.${eid}`, Math.min(R.stage || 0, 3)), 3));
}
