// 未修・书类（#/m/prep）：① 我的书类 = 自己写志望理由書・出願者調書等的工作台（导入 docx/txt → 按字数写 → AI 点评・提问・改日语表达 → 版本记录），
//   草稿只存本机 data/mishu/local/docs/（/api/mishu/docs・doc/<id>・doc-check・doc-import），AI 不代写；
// ② 死线清单（可勾选、随同步走）③ 34 校雷达（data/mishu/sync/schools.json）。面接练习在 #/m/iv（mishuiv.js）。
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
  if (!["doc", "chk", "radar"].includes(tab)) tab = "doc";
  X.pref.set("mprepTab", tab);
  const tabs = [["doc", "我的书类"], ["chk", "死线清单"], ["radar", "34 校雷达"]];
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>书类</h1><span class="muted small">志望理由書・出願者調書等：你自己写，AI 只点评、提问、改日语表达。面试练习在「面接」</span></div>
    <div class="m-tabs">${tabs.map(([k, n]) => `<a href="#/m/prep/${k}" class="${k === tab ? "on" : ""}">${n}</a>`).join("")}<a href="#/m/iv">面接练习 →</a></div><div id="mp"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mp");
  let SC; try { SC = await H.schools(); } catch { box.innerHTML = H.needLocal("学校资料"); return; }
  if (tab === "doc") return id ? docEdit(box, SC, id.split("?")[0]) : docs(box, SC);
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
  box.innerHTML = `<div class="st"><div class="small">每份书类一页：写（或导入 .docx / .txt）→ 保存成一个版本 → AI 点评。<b>草稿只存在这台电脑</b>（data/mishu/local/docs/，不同步、不进 git）。AI 不替你写内容：它只指出问题、问你要补什么经历、改日语表达，还会列出面试可能追问的问题（面接练习会用到你的书类）。</div>
      <div class="st-btns"><button class="act" data-new>＋ 新建一份书类</button><label class="act mini m-file">导入 .docx / .txt<input type="file" accept=".docx,.txt,.md" data-imp hidden></label></div></div>
    ${D.length ? D.map((d) => `<a class="tc-row" href="#/m/prep/doc/${d.id}"><span><b>${esc(d.title || d.kind)}</b> <span class="tag">${esc(name(d.school))}</span><span class="tag">${esc(d.kind || "")}</span></span>
      <span class="small ${d.limit && d.chars > d.limit ? "tc-warn" : "muted"}">${d.chars}${d.limit ? ` / ${d.limit}` : ""} 字 · ${d.n} 版${d.fb ? " · 已点评" : ""} · ${new Date(d.at).toLocaleDateString("sv-SE")}</span></a>`).join("")
      : `<div class="empty">还没有书类。日大要「志望理由書」，筑波要「出願者調書」（各栏字数见各校募集要项）。</div>`}`;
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
      <textarea class="st-in" data-k="prompt" rows="2" lang="ja" placeholder="设问・记入指示（从募集要项原样抄过来，例：「法曹を志望する理由と本研究科を志望する理由を600字以内で記述しなさい」）">${esc(d.prompt || "")}</textarea>
      <textarea class="st-in m-doctext" id="mdT" lang="ja" rows="16" placeholder="在这里写正文（である体／です・ます体按学校要求）">${esc(cur?.text || "")}</textarea>
      <div class="st-btns"><span class="m-cnt" id="mdN"></span><span class="sp"></span><button data-del class="mini">删除</button><button data-save>保存为新版本</button><button class="act" data-chk>保存并让 AI 点评</button></div>
      <div class="slot">${cur?.fb ? fbHtml(cur.fb) : ""}</div></div>
    ${d.versions?.length > 1 ? `<details class="st"><summary class="small">以前的版本（${d.versions.length - 1}）</summary>${d.versions.slice(0, -1).reverse().map((v, i) => `<details class="card"><summary class="small">${new Date(v.at).toLocaleString("sv-SE").slice(0, 16)} · ${cnt(v.text)} 字${v.fb ? ` · ${esc(v.fb.verdict || "")}` : ""}</summary><div lang="ja" class="m-oldv">${esc(v.text).replace(/\n/g, "<br>")}</div></details>`).join("")}</details>` : ""}`;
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
