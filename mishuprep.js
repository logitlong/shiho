// 未修・书类（#/m/prep）：① 我的书类 = 自己写志望理由書・出願者調書等的工作台（按两校官方书式一键建好各栏：设问原文・字数都来自募集要项；
//   导入 docx/txt → 按字数写 → AI 点评（五维体检・提问・改日语表达）→ 版本记录 → 打印手写用格线页），草稿只存本机 data/mishu/local/docs/，AI 不代写；
// ② 素材母库：6 组问题（每组写明依据的官方原文）挖本人的真实经历，AI 只苏格拉底式追问，不替你写（/api/mishu/material*）；
// ③ 死线清单（可勾选、随同步走）④ 34 校雷达（data/mishu/sync/schools.json）。面接练习在 #/m/iv（mishuiv.js）。
// 死线 = 自己填的出愿截止日 − 清单里每项的提前天数（leadDays，来自 schools.json）；学校的具体日程以当年募集要项为准，这里不替你猜日期。
let X, H;
export function initMishuPrep(ctx, h) { X = ctx; H = h; }
const P = () => H.coll("mprep");
const daysTo = (d) => Math.round((new Date(d + "T00:00:00") - new Date(X.today() + "T00:00:00")) / 864e5);
const addTo = (d, n) => { const x = new Date(d + "T00:00:00"); x.setDate(x.getDate() + n); return x.toLocaleDateString("sv-SE"); };

// 控制台用：没完成的排前面，按剩余天数
export async function deadlines() {
  const SC = await H.schools();
  const active = SC.defaultActive || Object.keys(SC.checklists || {});
  const out = [];
  for (const sid of active) {
    const due = P()[`m:due:${sid}`]?.date, name = SC.schools.find((s) => s.id === sid)?.name || sid;
    for (const it of SC.checklists?.[sid] || []) {
      const date = due ? addTo(due, -it.leadDays) : null;
      out.push({ ...it, sid, school: name.replace(/大学$/, ""), date, days: date ? daysTo(date) : null, done: !!P()[`m:chk:${it.id}`]?.on });
    }
  }
  return out.sort((a, b) => (a.done - b.done) || ((a.days ?? 1e9) - (b.days ?? 1e9)));
}

export async function viewPrep(tab, id) {
  const { app } = X;
  tab = (tab || X.pref.get("mprepTab", "doc")).split("?")[0];
  if (!["doc", "mat", "chk", "radar"].includes(tab)) tab = "doc";
  X.pref.set("mprepTab", tab);
  const tabs = [["doc", "我的书类"], ["mat", "素材母库"], ["chk", "死线清单"], ["radar", "34 校雷达"]];
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>书类</h1><span class="muted small">志望理由書・出願者調書等：你自己写，AI 只点评、提问、改日语表达。面试练习在「面接」</span></div>
    <div class="m-tabs">${tabs.map(([k, n]) => `<a href="#/m/prep/${k}" class="${k === tab ? "on" : ""}">${n}</a>`).join("")}<a href="#/m/iv">面接练习 →</a></div><div id="mp"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mp");
  let SC; try { SC = await H.schools(); } catch { box.innerHTML = H.needLocal("学校资料"); return; }
  if (tab === "doc") return id ? (/\?grid/.test(id) ? gridView(box, id.split("?")[0]) : docEdit(box, SC, id.split("?")[0])) : docs(box, SC);
  if (tab === "mat") return material(box);
  return tab === "radar" ? radar(box, SC) : checklist(box, SC);
}

// ---------- 我的书类 ----------
const KINDS = ["志望理由書", "出願者調書", "自己推薦書・活動報告", "社会人経験・職務経歴", "その他"];
const newId = () => "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const cnt = (s) => [...String(s || "").replace(/\s/g, "")].length;
async function docs(box, SC) {
  const { esc } = X;
  let D; try { D = (await H.api("/api/mishu/docs")).docs; } catch { box.innerHTML = H.needLocal("书类"); return; }
  const name = (sid) => SC.schools.find((s) => s.id === sid)?.name || sid || "（未指定学校）";
  const forms = SC.forms || {}, made = new Set(D.map((d) => d.formKey).filter(Boolean));
  const tpl = Object.entries(forms).map(([sid, F]) => {
    const left = F.items.filter((it) => !made.has(it.key));
    return `<div class="m-tpl"><b>${esc(name(sid))}</b> <span class="muted small">${F.items.map((it) => `${esc(it.title)}${it.limit ? `（${it.limit} 字以内）` : ""}`).join("・")}</span>
      <div class="muted small">${esc(F.note || "")} 出处：<a class="link" href="${esc(F.url)}" target="_blank" rel="noopener">${esc(F.source)}</a>（${esc(F.checked || "")} 核对）</div>
      ${left.length ? `<button class="act mini" data-tpl="${sid}">按官方书式建好 ${left.length} 栏</button>` : '<span class="tc-ok small">✓ 各栏已建好</span>'}</div>`;
  }).join("");
  // 官方书式的各栏按书式里的顺序排在前面，其余按最近修改
  const order = (d) => { const i = (forms[d.school]?.items || []).findIndex((it) => it.key === d.formKey); return i < 0 ? 99 : i; };
  const group = {}; for (const d of [...D].sort((a, b) => order(a) - order(b) || (b.at || 0) - (a.at || 0))) (group[d.school || ""] ||= []).push(d);
  const row = (d) => `<a class="tc-row" href="#/m/prep/doc/${d.id}"><span><b>${esc(d.title || d.kind)}</b> <span class="tag">${esc(d.kind || "")}</span>${d.formKey ? '<span class="tag on" title="设问和字数来自募集要项的官方书式">官方书式</span>' : ""}${d.hand ? '<span class="tag">可手写</span>' : ""}</span>
      <span class="small ${d.limit && d.chars > d.limit ? "tc-warn" : "muted"}">${d.n ? `${d.chars}${d.limit ? ` / ${d.limit}` : ""} 字 · ${d.n} 版${d.fb ? " · 已点评" : ""} · ${new Date(d.at).toLocaleDateString("sv-SE")}` : `还没写${d.limit ? `（${d.limit} 字以内）` : ""}`}</span></a>`;
  box.innerHTML = `<div class="st"><div class="small">每份书类一页：写（或导入 .docx / .txt）→ 保存成一个版本 → AI 点评（五维体检：空泛口号・可互换套话・履历动机断裂・在职计划不现实・AI 模板腔）。<b>草稿只存在这台电脑</b>（data/mishu/local/docs/，不同步、不进 git）。AI 不替你写内容：它只指出问题、问你要补什么经历、改日语表达，还会列出面试可能追问的问题（面接练习会用到你的书类）。
      写之前没想清楚经历的，先去 <a class="link" href="#/m/prep/mat">素材母库</a> 回答几组问题。</div>
      ${tpl ? `<h4>按学校的官方书式</h4>${tpl}` : ""}
      <div class="st-btns"><button class="act" data-new>＋ 新建一份书类</button><label class="act mini m-file">导入 .docx / .txt<input type="file" accept=".docx,.txt,.md" data-imp hidden></label></div></div>
    ${D.length ? Object.entries(group).map(([sid, xs]) => `<h4 class="m-dgroup">${esc(name(sid))}</h4>${xs.map(row).join("")}`).join("")
      : `<div class="empty">还没有书类。点上面「按官方书式建好」：筑波是「資格等調書」④-1・④-2（各 240 字以内）・⑤（140 字以内）和職歴調書，日大是「志望理由書」。</div>`}`;
  box.querySelectorAll("[data-tpl]").forEach((b) => (b.onclick = async () => {
    b.disabled = true;
    try { const r = await H.api("/api/mishu/doc-template", { school: b.dataset.tpl }); X.toast(`建好了 ${r.made.length} 栏`); docs(box, SC); }
    catch (err) { b.disabled = false; X.toast(err.message, 3000); }
  }));
  const mk = async (patch) => { const id = newId(); await H.api(`/api/mishu/doc/${id}`, { school: (SC.defaultActive || [])[0] || "", kind: KINDS[0], title: "", ...patch }, "PUT"); location.hash = `#/m/prep/doc/${id}`; };
  box.querySelector("[data-new]").onclick = () => mk({});
  box.querySelector("[data-imp]").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const b64 = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.readAsDataURL(f); });
    try { const { text } = await H.api("/api/mishu/doc-import", { name: f.name, b64 }); await mk({ title: f.name.replace(/\.[^.]+$/, ""), text }); }
    catch (err) { X.toast(err.message, 3000); }
  };
}
async function docEdit(box, SC, id) {
  const { esc } = X;
  let d; try { d = await H.api(`/api/mishu/doc/${id}`); } catch { box.innerHTML = `<div class="empty">没有这份书类。<a href="#/m/prep/doc">← 返回</a></div>`; return; }
  const cur = d.versions?.at(-1);
  const act = SC.defaultActive || [];
  const opts = [...SC.schools].sort((a, b) => act.includes(b.id) - act.includes(a.id));
  box.innerHTML = `<div class="st"><a class="link small" href="#/m/prep/doc">← 我的书类</a>
      <div class="m-docmeta"><input data-k="title" placeholder="标题（例：日大 志望理由書）" value="${esc(d.title || "")}">
        <select data-k="school"><option value="">学校</option>${opts.map((s) => `<option value="${s.id}" ${s.id === d.school ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select>
        <select data-k="kind">${KINDS.map((k) => `<option ${k === d.kind ? "selected" : ""}>${k}</option>`).join("")}</select>
        <label class="small">字数上限 <input type="number" data-k="limit" min="0" value="${d.limit || ""}" placeholder="按要项"></label></div>
      ${d.formKey ? `<div class="m-formq"><span class="tag on">官方书式</span> <span lang="ja">${esc(d.prompt || "（设问见官方书式）")}</span>${d.limit ? ` <b>（${d.limit} 字以内）</b>` : ""}
        <div class="muted small">出处：<a class="link" href="${esc(d.formUrl || "")}" target="_blank" rel="noopener">${esc(d.src || "募集要项")}</a>${d.hand ? "。日大：黑色笔手写，或用书式在电脑上写后打印，两种都可以" : ""}</div></div>
        <textarea class="st-in" data-k="prompt" rows="1" lang="ja" hidden>${esc(d.prompt || "")}</textarea>`
      : `<textarea class="st-in" data-k="prompt" rows="2" lang="ja" placeholder="设问・记入指示（从募集要项原样抄过来）">${esc(d.prompt || "")}</textarea>`}
      <details class="m-matside"><summary class="small">对照我的素材母库</summary><div class="small muted">载入中…</div></details>
      <textarea class="st-in m-doctext" id="mdT" lang="ja" rows="16" placeholder="在这里写正文（である体／です・ます体按学校要求）">${esc(cur?.text || "")}</textarea>
      <div class="st-btns"><span class="m-cnt" id="mdN"></span><span class="sp"></span><button data-del class="mini">删除</button><a class="act mini" href="#/m/prep/doc/${id}?grid" title="把最新一版排进原稿用纸格子，打印出来照着手写">格线页（手写用）</a><button data-save>保存为新版本</button><button class="act" data-chk>保存并让 AI 点评</button></div>
      <div class="slot">${cur?.fb ? fbHtml(cur.fb) : ""}</div></div>
    ${d.versions?.length > 1 ? `<details class="st"><summary class="small">以前的版本（${d.versions.length - 1}）</summary>${d.versions.slice(0, -1).reverse().map((v, i) => `<details class="card"><summary class="small">${new Date(v.at).toLocaleString("sv-SE").slice(0, 16)} · ${cnt(v.text)} 字${v.fb ? ` · ${esc(v.fb.verdict || "")}` : ""}</summary><div lang="ja" class="m-oldv">${esc(v.text).replace(/\n/g, "<br>")}</div></details>`).join("")}</details>` : ""}`;
  const side = box.querySelector(".m-matside");
  side.addEventListener("toggle", async () => {
    if (!side.open || side.dataset.ok) return; side.dataset.ok = 1;
    try {
      const M = await H.api("/api/mishu/material"), es = M.entries.filter((e) => e.a?.trim());
      side.querySelector("div").innerHTML = es.length ? es.map((e) => `<div class="m-matref"><span class="tag">${esc(M.groups.find((g) => g.id === e.g)?.name || "")}</span> ${esc(e.a).replace(/\n/g, "<br>")}${(e.thread || []).filter((t) => t.a?.trim()).map((t) => `<div class="muted">↳ ${esc(t.q)}：${esc(t.a)}</div>`).join("")}</div>`).join("")
        : `还没有素材。<a class="link" href="#/m/prep/mat">去素材母库写几条</a>`;
    } catch { side.querySelector("div").textContent = "读不到素材母库"; }
  });
  const ta = X.$("#mdT"), n = X.$("#mdN");
  const lim = () => +box.querySelector('[data-k="limit"]').value || 0;
  const upd = () => { const c = cnt(ta.value), L = lim(); n.textContent = `${c}${L ? ` / ${L}` : ""} 字`; n.classList.toggle("over", !!L && c > L); };
  ta.oninput = upd; box.querySelector('[data-k="limit"]').oninput = upd; upd();
  const meta = () => Object.fromEntries([...box.querySelectorAll("[data-k]")].map((el) => [el.dataset.k, el.value]));
  const save = async () => { d = await H.api(`/api/mishu/doc/${id}`, { ...meta(), text: ta.value }, "PUT"); H.tick(); return d; };
  box.querySelectorAll("input[data-k],select[data-k],textarea[data-k]").forEach((el) => (el.onchange = () => H.api(`/api/mishu/doc/${id}`, meta(), "PUT").catch(() => {})));
  box.querySelector("[data-save]").onclick = async () => { await save(); X.toast("已保存"); docEdit(box, SC, id); };
  box.querySelector("[data-del]").onclick = async () => { if (!confirm("删除这份书类？（会移到本机 docs/_trash，可以找回）")) return; await H.api(`/api/mishu/doc/${id}`, undefined, "DELETE"); location.hash = "#/m/prep/doc"; };
  box.querySelector("[data-chk]").onclick = async (e) => {
    if (!ta.value.trim()) return;
    e.target.disabled = true; e.target.textContent = "AI 点评中（约 30 秒）…";
    try { await save(); const g = await H.api("/api/mishu/doc-check", { id }); box.querySelector(".slot").innerHTML = fbHtml(g); H.tick("prep", 1); }
    catch (err) { X.toast(err.message, 3000); }
    e.target.disabled = false; e.target.textContent = "保存并让 AI 点评";
  };
}
function fbHtml(g) {
  const { esc } = X;
  return `<div class="why"><b>${esc(g.verdict || "")}</b> <span class="small ${g.over ? "tc-warn" : "muted"}">${g.chars} 字${g.over ? " · 超过字数上限" : ""}</span>
    <p>${esc(g.zh || "")}</p>
    ${g.answer ? `<div class="small">${g.answer.ok ? "✓" : "✗"} 是否正面回答设问：${esc(g.answer.zh || "")}</div>` : ""}
    ${g.dims?.length ? `<table class="m-dims"><caption class="small">五维体检（教授视角）</caption>${g.dims.map((x) => `<tr class="lv-${esc(x.level)}"><th>${esc(x.k)}</th><td class="lv">${{ ok: "✓ 没问题", warn: "△ 注意", ng: "✗ 要改", na: "— 不适用" }[x.level] || esc(x.level)}</td>
      <td>${x.quote ? `<span lang="ja" class="muted">「${esc(x.quote)}」</span> ` : ""}${esc(x.zh || "")}</td></tr>`).join("")}</table>` : ""}
    ${g.points?.length ? `<ul class="small">${g.points.map((p) => `<li><span class="tag">${esc(p.aspect)}</span>${p.quote ? `<span lang="ja" class="muted">「${esc(p.quote)}」</span> ` : ""}${esc(p.zh)}</li>`).join("")}</ul>` : ""}
    ${g.ask?.length ? `<div class="small"><b>需要你自己补充的（AI 不替你编）</b><ul>${g.ask.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}
    ${g.rewrites?.length ? `<div class="small"><b>日语表达</b>${g.rewrites.map((r) => `<div class="m-rw"><span lang="ja" class="del">${esc(r.quote)}</span> → <span lang="ja">${esc(r.better)}</span><div class="muted">${esc(r.zh || "")}</div></div>`).join("")}</div>` : ""}
    ${g.interview?.length ? `<div class="small"><b>面试可能据此追问</b>（面接练习会用到）<ul lang="ja">${g.interview.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : ""}</div>`;
}

async function checklist(box, SC) {
  const { esc } = X;
  const active = SC.defaultActive || Object.keys(SC.checklists || {});
  const dl = await deadlines();
  box.innerHTML = `<div class="muted small">清单和提前天数来自 schools.json（${esc(SC.source || "")}，${esc(SC.updated || "")} 整理）。先填各校当年募集要项上的<b>出愿截止日</b>，每一项的死线自动倒推；以学校官方要项为准。</div>` +
    active.map((sid) => {
      const s = SC.schools.find((x) => x.id === sid) || { name: sid }, due = P()[`m:due:${sid}`]?.date || "";
      return `<section class="card"><h3>${esc(s.name)} <label class="small muted">出愿截止日 <input type="date" data-due="${sid}" value="${due}"></label>
        ${(s.links || []).slice(0, 3).map((l) => `<a class="link small" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label.replace(/^[＞>★]+|★$/g, ""))}</a>`).join(" ")}</h3>
        <ul class="m-chk">${dl.filter((x) => x.sid === sid).map((x) => `<li class="${x.done ? "ok" : x.days == null ? "" : x.days < 0 ? "late" : x.days <= 14 ? "warn" : ""}">
          <label><input type="checkbox" data-chk="${x.id}" ${x.done ? "checked" : ""}> ${esc(x.title)}${x.required ? "" : ' <span class="tag">可选</span>'}</label>
          <span class="sp"></span><span class="small">${x.done ? `✓ ${P()[`m:chk:${x.id}`]?.at || ""}` : x.date ? `${x.date}（${x.days < 0 ? `已过 ${-x.days} 天` : `还剩 ${x.days} 天`}）` : `截止前 ${x.leadDays} 天`}</span></li>`).join("")}</ul></section>`;
    }).join("");
  box.querySelectorAll("[data-due]").forEach((el) => (el.onchange = () => { P()[`m:due:${el.dataset.due}`] = { date: el.value }; X.save(); viewPrep("chk"); }));
  box.querySelectorAll("[data-chk]").forEach((el) => (el.onchange = () => { P()[`m:chk:${el.dataset.chk}`] = { on: el.checked, at: el.checked ? X.today() : "" }; H.tick(); viewPrep("chk"); }));
}

function radar(box, SC) {
  const { esc } = X;
  const f = X.pref.get("mprepF", { q: "", sector: "", pref: "", evening: false, star: false });
  const sectors = [...new Set(SC.schools.map((s) => s.sector))], prefs = [...new Set(SC.schools.map((s) => s.prefecture))];
  const field = [["tracks", "未修入试区分"], ["written", "笔试（小论文等）"], ["english", "英语"], ["documents", "书类"], ["interview", "面试・口述"], ["weights", "配点・选拔方式"], ["persona", "求める学生像"], ["specialNotes", "特记（外国人・社会人・过去问）"]];
  const draw = () => {
    const q = f.q.trim().toLowerCase();
    const xs = SC.schools.filter((s) => (!f.sector || s.sector === f.sector) && (!f.pref || s.prefecture === f.pref) && (!f.evening || s.eveningWorkingFriendly) && (!f.star || P()[`m:sch:${s.id}`]?.on || s.primary)
      && (!q || JSON.stringify(s).toLowerCase().includes(q)));
    box.querySelector("#mpL").innerHTML = `<div class="muted small">${xs.length} / ${SC.schools.length} 校</div>` + xs.map((s) => `<details class="card m-school ${s.primary ? "primary" : ""}">
      <summary><button class="mini star ${P()[`m:sch:${s.id}`]?.on || s.primary ? "on" : ""}" data-star="${s.id}" title="关注">★</button><b>${esc(s.name)}</b>
        <span class="tag">${esc(s.sector)}</span><span class="tag">${esc(s.prefecture)}</span><span class="tag">${esc(s.schedule)}</span>${s.eveningWorkingFriendly ? '<span class="tag">在职友好</span>' : ""}${s.primary ? '<span class="tag on">主攻</span>' : ""}
        <span class="muted small m-oneline">${esc((s.interview || "").split("\n")[0].slice(0, 60))}</span></summary>
      <div class="m-sfull">${field.map(([k, n]) => s[k] ? `<div><h4>${n}</h4><div lang="ja">${esc(s[k]).replace(/\n/g, "<br>")}</div></div>` : "").join("")}
        <div>${(s.links || []).map((l) => `<a class="link small" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join(" · ")}</div></div></details>`).join("");
    box.querySelectorAll("[data-star]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); const k = `m:sch:${b.dataset.star}`; P()[k] = { on: !P()[k]?.on }; X.save(); draw(); }));
  };
  box.innerHTML = `<div class="m-filter"><input id="mpQ" placeholder="搜索（例：N1、社会人、面接なし）" value="${esc(f.q)}">
    <select id="mpS"><option value="">设置者</option>${sectors.map((x) => `<option ${x === f.sector ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
    <select id="mpP"><option value="">地区</option>${prefs.map((x) => `<option ${x === f.pref ? "selected" : ""}>${esc(x)}</option>`).join("")}</select>
    <label class="small"><input type="checkbox" id="mpE" ${f.evening ? "checked" : ""}> 在职友好</label><label class="small"><input type="checkbox" id="mpF" ${f.star ? "checked" : ""}> 只看关注・主攻</label></div>
    <div class="muted small">来源：${esc(SC.source || "")}（${esc(SC.updated || "")} 整理）。具体日期・配点以各校当年募集要项为准。</div><div id="mpL"></div>`;
  const bind = (id, k, prop = "value") => (box.querySelector(id).oninput = (e) => { f[k] = e.target[prop]; X.pref.set("mprepF", f); draw(); });
  bind("#mpQ", "q"); bind("#mpS", "sector"); bind("#mpP", "pref"); bind("#mpE", "evening", "checked"); bind("#mpF", "star", "checked");
  draw();
}

// ---------- 素材母库：6 组问题挖本人的真实经历；AI 只追问「具体是哪件事・你做了什么・结果・为什么・和法曹怎么连上」，不替你写 ----------
const EL = { 場面: "场面", 行動: "你做了什么", 結果: "结果", 気づき: "感受・学到", 法曹とのつながり: "和法曹的联系" };
const newMid = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
async function material(box) {
  const { esc } = X;
  let M; try { M = await H.api("/api/mishu/material"); } catch { box.innerHTML = H.needLocal("素材母库"); return; }
  const entry = (e) => `<div class="card m-mat" data-mid="${e.id}">
      <textarea class="st-in" data-a rows="4" placeholder="用中文或日语都行，想到什么写什么：哪一年、在哪里、发生了什么、你做了什么、结果怎样">${esc(e.a || "")}</textarea>
      ${e.check ? `<div class="m-matck small">${Object.keys(EL).map((k) => { const st = (e.check.have || []).includes(k) ? "on" : (e.check.part || []).includes(k) ? "part" : ""; return `<span class="m-el ${st}" title="${st === "on" ? "已经写到" : st === "part" ? "写到一部分" : "还没写到"}">${st === "on" ? "✓" : st === "part" ? "△" : "○"} ${EL[k]}</span>`; }).join("")}
        <div>${esc(e.check.zh || "")}</div>${e.check.strong?.length ? `<div class="muted">能写进书类的事实：${e.check.strong.map(esc).join("；")}</div>` : ""}</div>` : ""}
      ${(e.thread || []).map((t, k) => `<div class="m-follow"><div class="small"><b>追问 ${k + 1}</b> ${esc(t.q)}</div><textarea class="st-in" data-t="${k}" rows="2" placeholder="你的回答">${esc(t.a || "")}</textarea></div>`).join("")}
      <div class="st-btns"><span class="muted small">${e.upd ? `更新于 ${new Date(e.upd).toLocaleString("sv-SE").slice(0, 16)}` : ""}</span><span class="sp"></span>
        <button class="mini" data-mdel>删除</button><button data-msave>保存</button><button class="act" data-mask>${e.thread?.length ? "保存并让 AI 再追问" : "保存并让 AI 追问"}</button></div></div>`;
  box.innerHTML = `<div class="st small">先把经历挖出来，再写书类：每组一个问题，<b>用你自己的话</b>写（中文也行），AI 读完只<b>追问</b>你漏掉的部分（场面・你做了什么・结果・感受・和法曹的联系），<b>不替你写、不帮你编</b>。
      这里写下的就是你的「事实」：书类点评会提醒你哪条素材可以用上，面接的示范回答也只用这里和书类里的事实。只存在这台电脑（data/mishu/local/docs/_material.json）。
      <div class="muted">每组问题的依据：${esc(M.src)}</div></div>
    ${M.groups.map((g) => { const es = M.entries.filter((e) => e.g === g.id); return `<section class="card m-matg" data-g="${g.id}"><h3>${esc(g.name)} <span class="muted small">${es.filter((e) => e.a?.trim()).length} 条</span></h3>
      <div>${esc(g.q)}</div>
      <details class="small"><summary class="muted">为什么问这个（官方原文）</summary>${g.basis.map(([k, v]) => `<div><span class="tag">${esc(k)}</span><span lang="ja">「${esc(v)}」</span></div>`).join("")}</details>
      ${es.map(entry).join("")}<button class="mini" data-madd="${g.id}">＋ 写一条经历</button></section>`; }).join("")}`;
  const body = (el) => ({ g: el.closest("[data-g]").dataset.g, a: el.querySelector("[data-a]").value, thread: [...el.querySelectorAll("[data-t]")].map((t) => ({ a: t.value })) });
  const save = (el) => H.api(`/api/mishu/material/${el.dataset.mid}`, body(el), "PUT");
  box.querySelectorAll("[data-madd]").forEach((b) => (b.onclick = async () => { await H.api(`/api/mishu/material/${newMid()}`, { g: b.dataset.madd, a: "" }, "PUT"); await material(box); box.querySelector(`[data-g="${b.dataset.madd}"] .m-mat:last-of-type textarea`)?.focus(); }));
  box.querySelectorAll(".m-mat").forEach((el) => {
    el.querySelector("[data-msave]").onclick = async () => { await save(el); X.toast("已保存"); };
    el.querySelector("[data-mdel]").onclick = async () => { if (!confirm("删除这条素材？")) return; await H.api(`/api/mishu/material/${el.dataset.mid}`, undefined, "DELETE"); material(box); };
    el.querySelector("[data-mask]").onclick = async (e) => {
      if (!el.querySelector("[data-a]").value.trim()) return X.toast("先写下你的经历");
      e.target.disabled = true; e.target.textContent = "AI 读你的经历（约 20 秒）…";
      try { await save(el); const x = await H.api("/api/mishu/material-ask", { id: el.dataset.mid }); H.tick("prep", 1); await material(box); box.querySelector(`[data-mid="${x.id}"]`)?.scrollIntoView({ block: "center" }); }
      catch (err) { e.target.disabled = false; e.target.textContent = "保存并让 AI 追问"; X.toast(err.message, 3000); }
    };
  });
}

// ---------- 格线页：把最新一版排进原稿用纸的格子（横书），打印出来照着手写 ----------
//   规则：段落另起一行、句读点和闭括号不放行首（挂在上一行格外）；字数以你设的每行字数为准，和官方书式的行数・字数不一定一样。
const HEAD_NG = "、。，．」』）〕】";
function gridRows(text, cols) {
  const rows = [];
  for (const para of String(text || "").replace(/\r/g, "").split("\n")) {
    let row = [];
    for (const c of [...para]) {
      if (row.length >= cols) { if (HEAD_NG.includes(c) && row.length === cols) { row.push(c); continue; } rows.push(row); row = []; }
      row.push(c);
    }
    rows.push(row);
  }
  while (rows.length && !rows.at(-1).length) rows.pop();
  return rows;
}
async function gridView(box, id) {
  const { esc } = X;
  let d; try { d = await H.api(`/api/mishu/doc/${id}`); } catch { box.innerHTML = `<div class="empty">没有这份书类。</div>`; return; }
  const text = d.versions?.at(-1)?.text || "";
  const cfg = X.pref.get("mgrid", { cols: 20, rows: 20 });
  const draw = () => {
    const rows = gridRows(text, cfg.cols), pages = [];
    for (let i = 0; i < Math.max(1, rows.length); i += cfg.rows) pages.push(rows.slice(i, i + cfg.rows));
    box.querySelector(".m-gpages").innerHTML = pages.map((pg, pi) => `<section class="m-gpage" style="--cols:${cfg.cols}">
      <div class="m-ghead"><b lang="ja">${esc(d.title || d.kind)}</b><span>${cnt(text)}${d.limit ? ` / ${d.limit}` : ""} 字　${pi + 1} / ${pages.length}</span></div>
      <div class="m-grid">${Array.from({ length: cfg.rows }, (_, r) => { const row = pg[r] || []; return `<div class="m-grow">${Array.from({ length: cfg.cols }, (_, c) => `<span>${esc(row[c] || "")}</span>`).join("")}<i>${esc(row[cfg.cols] || "")}</i></div>`; }).join("")}</div>
      <div class="m-gfoot">${cfg.cols} × ${cfg.rows} 字</div></section>`).join("");
  };
  box.innerHTML = `<div class="st m-gridctl"><a class="link small" href="#/m/prep/doc/${id}">← 回到书类</a>
      <div class="small">把<b>最新保存的一版</b>排进格子打印，用来照着练手写（字的大小・行距・不出格）。${d.hand ? "日大的志望理由書官方书式可以手写（黑色墨水笔・圆珠笔，不能用可擦笔），也可以在电脑上写后打印。" : ""}<b>官方书式的行数和每行字数以下载的书式为准</b>，这里每行几个字可以自己调。</div>
      <div class="st-btns"><label class="small">每行 <select data-cols>${[20, 25, 30, 40].map((n) => `<option ${n === cfg.cols ? "selected" : ""}>${n}</option>`).join("")}</select> 字</label>
        <label class="small">每页 <select data-rows>${[10, 20, 25].map((n) => `<option ${n === cfg.rows ? "selected" : ""}>${n}</option>`).join("")}</select> 行</label><span class="sp"></span><button class="act" data-print>打印</button></div></div>
    ${text.trim() ? "" : `<div class="empty">这份书类还没有保存过内容。</div>`}<div class="m-gpages"></div>`;
  box.querySelector("[data-cols]").onchange = (e) => { cfg.cols = +e.target.value; X.pref.set("mgrid", cfg); draw(); };
  box.querySelector("[data-rows]").onchange = (e) => { cfg.rows = +e.target.value; X.pref.set("mgrid", cfg); draw(); };
  box.querySelector("[data-print]").onclick = () => { document.body.classList.add("m-printing"); window.print(); setTimeout(() => document.body.classList.remove("m-printing"), 500); };
  draw();
}
