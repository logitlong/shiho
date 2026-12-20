// 未修・书类・口述：筑波/日大前置资格死线清单（可勾选、随同步走）+ 34 校结构化查阅雷达（data/mishu/sync/schools.json）。
// 书类工坊（志望理由书・出願者調書）与语音口述是 Phase 2，这里只放说明占位。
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

export async function viewPrep(tab) {
  const { app } = X;
  tab ||= X.pref.get("mprepTab", "chk");
  X.pref.set("mprepTab", tab);
  const tabs = [["chk", "死线清单"], ["radar", "34 校雷达"], ["doc", "书类工坊"], ["oral", "语音口述"]];
  app.innerHTML = `<div class="toc-head">${H.back()}<h1>书类・面接</h1></div>
    <div class="m-tabs">${tabs.map(([k, n]) => `<a href="#/m/prep/${k}" class="${k === tab ? "on" : ""}">${n}${k === "doc" || k === "oral" ? '<span class="tag">Phase 2</span>' : ""}</a>`).join("")}</div><div id="mp"><div class="muted">载入中…</div></div>`;
  const box = X.$("#mp");
  if (tab === "doc" || tab === "oral") return void (box.innerHTML = phase2(tab));
  let SC; try { SC = await H.schools(); } catch { box.innerHTML = H.needLocal("学校资料"); return; }
  return tab === "radar" ? radar(box, SC) : checklist(box, SC);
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

function phase2(tab) {
  return tab === "doc"
    ? `<div class="st"><b>书类工坊（Phase 2，尚未开放）</b><p>计划：筑波「出願者調書」（140・300 字等短框）与日大「志望理由書」（600 字以内手写）按框分段写作 → 双 AI 批改 → 版本对比。</p>
      <p class="muted small">书类是你自己的经历和动机，系统只做结构提示和日语表达批改，不会代写；草稿属于隐私，只存本机 <code>data/mishu/local/</code>。现在可以先在「死线清单」里勾选准备进度。</p></div>`
    : `<div class="st"><b>语音口述（Phase 2，尚未开放）</b><p>计划：按各校面试・口述形式（见「34 校雷达」里的「面试・口述」栏）做录音作答 → 转写 → 批改。</p>
      <p class="muted small">筑波・日大的面试形式请先在雷达里确认；题目只用学校公开的形式说明和自己的书类，不让 AI 编假想事案。</p></div>`;
}
