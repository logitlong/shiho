// AI 学习规划（首页）。做法和宅建学习站一样：
// 四层：总规划（到考试）→ 本月 → 本周 → 今天。电脑上开着本地服务时用 Claude 生成（手机只看、打勾）；存在 S.aiPlan，会同步。
// S.aiPlan = { master, month, week, day, pendingMaster: {plan, note, t}, changes: [{t, d, text, note, levels}] }
// 「调整规划」：说一句新情况，AI 判断影响到哪几层，只改需要改的；总规划的修改要点「采用」才生效。
// 有总规划后，每天第一次打开首页自动补齐缺的层；这周落后或超前时提示让 AI 调整。
import { SUBJECTS, LECTURES, LECTURE_BY_ID, SUBJECT_BY_ID } from "./toc.js?v=51173bffcb";
import { ENV, apiUrl } from "./store.js?v=51173bffcb";

let X; // app.js 传进来：$, esc, save, today, state(), cfg(), dueCards(), refresh()
export const initPlan = (ctx) => (X = ctx);
const S = () => X.state();
const today = () => X.today();
const esc = (s) => X.esc(s);

const KIND = { learn: "看新课", review: "复习到期卡片", cards: "默写论证", quiz: "○×", essay: "答案练习", other: "其他" };
const TABS = [["day", "今天"], ["week", "本周"], ["month", "本月"], ["master", "总规划"]];
const NAME = { day: "今天", week: "本周", month: "本月", master: "总规划" };
const aiPlan = () => (S().aiPlan ||= {});
const isDate = (x) => /^\d{4}-\d\d-\d\d$/.test(x || "");
const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
const wkOf = (d) => "日一二三四五六"[new Date(d + "T00:00").getDay()];
const dkey = (ms) => new Date(ms).toLocaleDateString("sv-SE");
const addDays = (n, from = today()) => { const d = new Date(from + "T00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00") - new Date(a + "T00:00")) / 864e5);
const str = (x) => String(x ?? "").trim();
const lecDone = (id) => !!S().lectures[id]?.done;
const minsAt = (d) => Math.round((S().days[d] || 0) / 60);
const examDate = () => X.cfg().exam;

const hrefOf = (t) => t.point && LECTURE_BY_ID[t.point] ? `#/l/${t.point}${t.kind === "cards" ? "//cards" : t.kind === "quiz" ? "//quiz" : ""}`
  : { review: "#/review", essay: "#/practice", cards: "#/review", quiz: "#/review" }[t.kind] || "";
// 看学习记录就知道做没做的任务：看新课（这讲学完了）、默写这讲的论证 / 做这讲的 ○×（那天有记录）、复习（那天练过且没有到期的了）
function autoDone(t, d = today()) {
  const s = S();
  if (t.kind === "learn") return !!t.point && lecDone(t.point);
  const on = (coll, at) => Object.entries(s[coll] || {}).some(([k, v]) => (!t.point || k.startsWith(t.point + "#")) && at(v) && dkey(at(v)) === d);
  if (t.kind === "cards" && t.point) return on("cards", (v) => v.reps && v.t);
  if (t.kind === "quiz" && t.point) return on("quiz", (v) => v.at);
  if (t.kind === "review") return d === today() && !X.dueCards().length && Object.values(s.cards || {}).some((v) => v.reps && v.t && dkey(v.t) === d);
  return false;
}
const taskDone = (t) => t.done || autoDone(t);
const dayPlan = () => (aiPlan().day?.d === today() ? aiPlan().day : null);
const weekPlan = () => { const w = aiPlan().week; return w && w.days?.some((x) => x.d >= today()) ? w : null; };
const monthPlan = () => { const m = aiPlan().month; return m && m.to >= today() ? m : null; };
const tipsOf = (x) => (Array.isArray(x?.tips) ? x.tips : []);

// ----- AI 返回的 JSON 整理成固定格式 -----
const normTask = (x) => ({ text: str(x.text), point: LECTURE_BY_ID[x.point] ? x.point : "", kind: KIND[x.kind] ? x.kind : "other", mins: Number(x.mins) || 0 });
const normTips = (j) => (Array.isArray(j.tips) ? j.tips : []).map(str).filter(Boolean).slice(0, 5);
// 本月目标用「科目 + 第几講到第几講」表示，这里展开成讲次 id
const rangeIds = (x) => { const s = SUBJECT_BY_ID[x.subj]; if (!s) return []; const a = Math.max(1, +x.from || 1), b = Math.min(s.lectures.length, +x.to || 0); return s.lectures.filter((l) => l.n >= a && l.n <= b).map((l) => l.id); };
const NORM = {
  day(j) { const tasks = (j.tasks || []).filter((x) => x?.text).map((x) => ({ ...normTask(x), done: false })); if (!tasks.length) throw new Error("没有排出任务"); return { d: today(), tips: normTips(j), tasks }; },
  week(j) { const days = (j.days || []).filter((x) => isDate(x?.d)).map((x) => ({ d: x.d, focus: str(x.focus), mins: Number(x.mins) || 0, items: (x.items || []).map((it) => typeof it === "string" ? { text: it, point: "", kind: "other" } : normTask(it)).filter((it) => it.text) }));
    if (!days.length) throw new Error("没有排出每天的安排"); return { from: today(), tips: normTips(j), days }; },
  month(j) { const weeks = (j.weeks || []).filter((x) => isDate(x?.from) && isDate(x?.to)).map((x) => ({ from: x.from, to: x.to, focus: str(x.focus) }));
    const targets = (j.targets || []).filter((x) => x?.text).map((x) => ({ text: str(x.text), points: rangeIds(x) }));
    if (!targets.length && !weeks.length) throw new Error("没有排出本月目标");
    return { from: today(), to: weeks.length ? weeks.at(-1).to : addDays(30), tips: normTips(j), targets, weeks }; },
  master(j) { const phases = (j.phases || []).filter((x) => x?.title && isDate(x.from) && isDate(x.to)).map((x) => ({ from: x.from, to: x.to, title: str(x.title),
      books: (x.books || []).filter((b) => SUBJECT_BY_ID[b]), goals: (x.goals || []).map(str).filter(Boolean), mins: Number(x.mins) || 0, minsWeekend: Number(x.minsWeekend) || 0 }));
    if (!phases.length) throw new Error("没有排出阶段");
    return { tips: normTips(j), phases, milestones: (j.milestones || []).filter((x) => isDate(x?.d) && x.text).map((x) => ({ d: x.d, text: str(x.text) })), habits: (j.habits || []).map(str).filter(Boolean) }; },
};

// ----- 发给 AI 的材料：全部讲次清单 + 学习记录 + 已有规划 -----
async function planContext() {
  const s = S(), A = aiPlan(), now = new Date(), c = X.cfg();
  const lines = [`今天：${today()}（周${wkOf(today())}），现在 ${now.toTimeString().slice(0, 5)}；筑波既修者笔试：${c.exam}（还有 ${daysBetween(today(), c.exam)} 天；这个日期是学生自己设的，正式日期以募集要項为准）`];
  lines.push(`\n【科目】` + SUBJECTS.map((sj) => { const done = sj.lectures.filter((l) => lecDone(l.id)); const left = sj.dur - done.reduce((a, l) => a + l.dur, 0);
    return `${sj.id} ${sj.title}${sj.nyushi === false ? "（入试不考，司法考试才考）" : ""}：${sj.lectures.length} 講，学完 ${done.length}，剩余视频 ${Math.round(left / 60)} 分钟（原速）`; }).join("；"));
  // 卡片、○× 的记录按讲汇总
  const per = {};
  const P = (id) => (per[id] ||= { cards: 0, due: 0, q: 0, ok: 0 });
  for (const [k, v] of Object.entries(s.cards || {})) { const p = P(k.split("#")[0]); if (v.reps) p.cards++; if (v.due && v.due <= today()) p.due++; }
  for (const [k, v] of Object.entries(s.quiz || {})) { const p = P(k.split("#")[0]); p.q += v.n || 0; p.ok += v.ok || 0; }
  const RL = X.rank?.()?.lectures;
  lines.push(`\n【所有讲次】格式：id | 标题 | 时长(分) | 状态 | 练过的论证卡片数(到期数) | ○×正确率${RL ? " | 出处" : ""}。没写状态 = 还没看。`);
  if (RL) lines.push(`「出处」列是外部数据，不是评价：司n / 予n / 筑n = 这一讲的论点在 司法試験 / 予備試験 / 筑波既修者笔试 的论文里出过 n 次（按官方出題趣旨统计；筑波只有令和 2〜8 年度 7 年的数据，所以数字小）；讲 = 讲师讲课时亲口说的ランク；加 = 在加藤ゼミナール公开的重要论点表里。空 = 没有出处，不等于不重要。`);
  for (const l of LECTURES) {
    const r = s.lectures[l.id], p = per[l.id];
    const st = r?.done ? "学完" : r?.pos > 5 && r.dur ? `看到${Math.round((r.pos / r.dur) * 100)}%` : "";
    const e = RL?.[l.id], src = e ? [e.s ? `司${e.s}` : "", e.y ? `予${e.y}` : "", e.k ? `筑${e.k}` : "", e.i?.length ? `讲${[...new Set(e.i.map((x) => x.r))].join("/")}` : "", e.kato ? "加" : ""].filter(Boolean).join(" ") : "";
    lines.push(`${l.id} | ${l.title} | ${Math.round(l.dur / 60)} | ${st} | ${p?.cards ? `${p.cards}(${p.due})` : ""} | ${p?.q ? `${p.ok}/${p.q}` : ""}${RL ? ` | ${src}` : ""}`);
  }
  const wrong = Object.values(s.quiz || {}).filter((v) => v.last === false).length;
  lines.push(`\n【今天】到期的论证卡片 ${X.dueCards().length} 张；上次答错的 ○× ${wrong} 道；今天已经学了 ${minsAt(today())} 分钟`);
  lines.push(`\n【最近 14 天学习时间（分钟，含看视频、默写、○×）】` + Array.from({ length: 14 }, (_, i) => addDays(i - 13)).map((d) => `${md(d)}:${minsAt(d)}`).join(" "));
  const recent = Object.entries(s.lectures).filter(([id, v]) => v.at && LECTURE_BY_ID[id]).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
  if (recent.length) lines.push(`【最近打开的讲】` + recent.map(([id, v]) => `${id}（${dkey(v.at)}${v.done ? " 学完" : ""}）`).join("、"));
  try { // 答案练习做了多少（要本地服务）
    const [ans, probs] = await Promise.all([fetch(apiUrl("/api/answers")).then((r) => r.json()), fetch(apiUrl("/api/problems")).then((r) => r.json())]);
    const bySubj = {}; for (const a of ans) { const p = probs.find((x) => x.id === a.problem); if (p) bySubj[p.subject] = (bySubj[p.subject] || 0) + 1; }
    const n = (f) => probs.filter(f).length, ls = probs.filter((p) => p.source === "lawschool");
    lines.push(`【答案练习】题库 ${probs.length} 题（司法試験・予備試験 論文过去问 ${n((p) => p.source === "kakomon")}；筑波本校过去问 ${n((p) => p.school === "tkb")}；其他法科大学院既修者入试 ${ls.length - n((p) => p.school === "tkb")} 题 / ${new Set(ls.map((p) => p.school)).size - (ls.some((p) => p.school === "tkb") ? 1 : 0)} 校）；已作答 ${ans.length} 份` + (ans.length ? `（${Object.entries(bySubj).map(([k, n]) => `${SUBJECT_BY_ID[k]?.title || (k === "jitsumu" ? "法律実務基礎科目" : k)} ${n}`).join("、")}）` : ""));
  } catch {}
  if (A.master) lines.push(`\n【已有总规划】${tipsOf(A.master).join("；")}\n` + A.master.phases.map((x) => `${x.from}〜${x.to} ${x.title}（${x.books?.join(",") || ""}；平日 ${x.mins} 分 / 周末 ${x.minsWeekend} 分）：${(x.goals || []).join("；")}`).join("\n")
    + (A.master.milestones?.length ? `\n里程碑：${A.master.milestones.map((m) => `${m.d} ${m.text}`).join("；")}` : "") + (A.master.habits?.length ? `\n习惯：${A.master.habits.join("；")}` : ""));
  const m = monthPlan(); if (m) lines.push(`\n【已有本月规划】${m.from}〜${m.to}\n目标：${m.targets.map((t) => `${t.text}（${t.points.filter(lecDone).length}/${t.points.length} 講学完）`).join("；")}\n` + m.weeks.map((w) => `${w.from}〜${w.to} ${w.focus}`).join("\n"));
  const w = weekPlan(); if (w) lines.push(`\n【已有本周规划】\n` + w.days.map((x) => `${x.d} ${x.focus}（计划 ${x.mins} 分钟${x.d < today() ? `，实际 ${minsAt(x.d)} 分钟` : ""}）：${x.items.map((it) => `${autoDone(it, x.d) ? "[已完成]" : ""}${it.text}`).join("；")}`).join("\n"));
  const dp = dayPlan(); if (dp) lines.push(`\n【今天已有的规划和完成情况】\n` + dp.tasks.map((t) => `${taskDone(t) ? "[已完成]" : "[未完成]"} ${t.text}`).join("\n"));
  if (A.changes?.length) lines.push(`\n【以前的调整记录】\n` + A.changes.slice(-10).map((ch) => `${ch.d}：${ch.note}`).join("\n"));
  return lines.join("\n");
}

// ----- 进度偏离：这周到昨天为止，计划的课看了多少、时间学了多少 -----
function driftInfo() {
  const w = weekPlan(); if (!w) return null;
  const past = w.days.filter((x) => x.d < today()); if (!past.length) return null;
  const items = past.flatMap((x) => x.items.filter((it) => it.point && it.kind === "learn").map((it) => lecDone(it.point)));
  const done = items.filter(Boolean).length, plan = past.reduce((n, x) => n + x.mins, 0), real = past.reduce((n, x) => n + minsAt(x.d), 0);
  const ahead = w.days.filter((x) => x.d > today()).flatMap((x) => x.items).filter((it) => it.kind === "learn" && it.point && lecDone(it.point)).length;
  if ((items.length >= 2 && done / items.length < 0.5) || (plan >= 60 && real < plan * 0.5))
    return { kind: "behind", text: `这周到昨天：计划的课 ${done}/${items.length} 講学完，时间 ${real}/${plan} 分钟`, ask: `这周进度落后了（计划的课 ${done}/${items.length} 講学完，计划 ${plan} 分钟、实际只学了 ${real} 分钟），请按实际情况调整。` };
  if (ahead >= 2) return { kind: "ahead", text: `进度比计划快：后面几天的 ${ahead} 講已经学完了`, ask: `这周进度比计划快（后面几天的 ${ahead} 講已经学完），请往后多排一些。` };
  return null;
}

// ----- 图表 -----
const kindBar = (tasks) => `<div class="aip-tbar">${tasks.map((t) => `<i class="k-${t.kind} ${taskDone(t) ? "done" : ""}" style="flex:${t.mins || 5}" title="${esc(t.text)}（${t.mins} 分钟）"></i>`).join("")}</div>`;
const kindLegend = (tasks) => `<div class="aip-legend">${[...new Set(tasks.map((t) => t.kind))].map((k) => `<span><i class="k-${k}"></i>${KIND[k]} ${tasks.filter((t) => t.kind === k).reduce((n, t) => n + t.mins, 0)} 分</span>`).join("")}</div>`;
const tipsHtml = (x) => { const t = tipsOf(x); return t.length ? `<ul class="aip-tips">${t.map((y) => `<li>${esc(y)}</li>`).join("")}</ul>` : ""; };
const bookTags = (ids) => (ids || []).map((b) => `<span class="aip-bk">${esc(SUBJECT_BY_ID[b].title)}</span>`).join("");

function dayView(dp) {
  const doneMin = dp.tasks.filter(taskDone).reduce((n, t) => n + t.mins, 0), all = dp.tasks.reduce((n, t) => n + t.mins, 0);
  return `<div class="aip-sum"><b>${doneMin}</b> / ${all} 分钟　·　${dp.tasks.filter(taskDone).length}/${dp.tasks.length} 项<span class="muted small">　·　今天实际学了 ${minsAt(today())} 分钟</span></div>
    ${kindBar(dp.tasks)}${kindLegend(dp.tasks)}
    <div class="aip-tasks">${dp.tasks.map((t, i) => { const h = hrefOf(t), done = taskDone(t), auto = !t.done && autoDone(t);
      return `<div class="aip-row ${done ? "done" : ""}"><button class="aip-ck" data-aip="${i}" ${auto ? `disabled title="看学习记录已经完成了"` : `title="点一下打勾 / 取消"`}></button>
      <i class="aip-kd k-${t.kind}"></i><div class="aip-row-t"><div>${esc(t.text)}</div><div class="small muted">${KIND[t.kind]}${t.mins ? ` · ${t.mins} 分钟` : ""}${auto ? " · 已自动完成" : ""}</div></div>${h && !done ? `<a class="act" href="${h}">去做</a>` : ""}</div>`; }).join("")}</div>
    ${tipsHtml(dp)}`;
}
function weekView(wp) {
  const max = Math.max(1, ...wp.days.map((x) => Math.max(x.mins, x.d <= today() ? minsAt(x.d) : 0)));
  return `<div class="aip-week">${wp.days.map((x) => { const real = x.d <= today() ? minsAt(x.d) : null;
    return `<div class="aip-wd ${x.d === today() ? "on" : x.d < today() ? "past" : ""}">
      <div class="aip-wd-h"><b>${x.d === today() ? "今天" : md(x.d)}</b><span class="muted">周${wkOf(x.d)}</span></div>
      <div class="aip-mb" title="计划 ${x.mins} 分钟${real !== null ? `，实际 ${real} 分钟` : ""}"><i class="plan" style="width:${(x.mins / max) * 100}%"></i>${real !== null ? `<i class="real" style="width:${(real / max) * 100}%"></i>` : ""}</div>
      <div class="aip-mn muted">${real !== null ? `${real} / ` : ""}${x.mins} 分</div>
      <div class="aip-wd-f">${esc(x.focus)}</div>
      ${x.items.map((it) => { const ok = autoDone(it, x.d) || (it.kind === "learn" && it.point && lecDone(it.point)); const h = hrefOf(it);
        return `<${h ? `a href="${h}"` : "div"} class="aip-it k-${it.kind} ${ok ? "ok" : ""}" title="${KIND[it.kind]}">${ok ? "✓ " : ""}${esc(it.text)}</${h ? "a" : "div"}>`; }).join("")}</div>`; }).join("")}</div>
    <div class="aip-legend"><span><i class="mb-plan"></i>计划时间</span><span><i class="mb-real"></i>实际学的</span>${Object.entries(KIND).filter(([k]) => wp.days.some((x) => x.items.some((it) => it.kind === k))).map(([k, v]) => `<span><i class="k-${k}"></i>${v}</span>`).join("")}</div>
    ${tipsHtml(wp)}`;
}
function monthView(m) {
  return `<div class="small muted" style="margin:8px 0 4px">${md(m.from)} 〜 ${md(m.to)}</div>
    <div class="aip-targets">${m.targets.map((t) => { const n = t.points.length, d = t.points.filter(lecDone).length;
      return `<div class="aip-tg"><div>${esc(t.text)}</div>${n ? `<div class="aip-tg-b"><i style="width:${(d / n) * 100}%"></i></div><span class="aip-tg-v">${d}/${n} 講</span>` : `<span></span><span class="aip-tg-v muted">—</span>`}</div>`; }).join("")}</div>
    <div class="aip-weeks">${m.weeks.map((w) => { const on = w.from <= today() && today() <= w.to;
      return `<div class="aip-wk ${on ? "on" : w.to < today() ? "past" : ""}" style="flex:${daysBetween(w.from, w.to) + 1}"><div class="small muted">${md(w.from)}–${md(w.to)}</div><div>${esc(w.focus)}</div></div>`; }).join("")}</div>
    ${tipsHtml(m)}`;
}
let selPhase = null;
function masterView(mp, pending) {
  const exam = examDate();
  const t0 = [today(), ...mp.phases.map((x) => x.from)].sort()[0], t1 = [exam, ...mp.phases.map((x) => x.to)].sort().at(-1);
  const span = Math.max(1, daysBetween(t0, t1));
  const P = (d) => Math.max(0, Math.min(100, (daysBetween(t0, d) / span) * 100));
  const ticks = []; for (let d = new Date(t0.slice(0, 7) + "-01T00:00"); d.toLocaleDateString("sv-SE") <= t1; d.setMonth(d.getMonth() + 1)) { const s = d.toLocaleDateString("sv-SE"); if (s >= t0) ticks.push(s); }
  const curI = mp.phases.findIndex((x) => x.from <= today() && today() <= x.to);
  const sel = mp.phases[selPhase ?? (curI >= 0 ? curI : 0)] || mp.phases[0];
  return `${pending ? `<div class="aip-pend-tag">AI 建议的新版本（还没采用）</div>` : ""}
    <div class="gantt">
      <div class="gt-axis">${ticks.map((d) => `<span style="left:${P(d)}%">${+d.slice(5, 7)}月</span>`).join("")}</div>
      <div class="gt-ms">${(mp.milestones || []).map((m) => `<i style="left:${P(m.d)}%" title="${md(m.d)} ${esc(m.text)}"></i>`).join("")}</div>
      ${mp.phases.map((x, i) => { const l = P(x.from), w = Math.max(2, P(x.to) - P(x.from)), narrow = w < 22;
        return `<div class="gt-row"><div class="gt-bar ${x === sel ? "sel" : ""} ${x.to < today() ? "past" : ""}" data-phase="${i}"
        style="left:${l}%;width:${w}%" title="${md(x.from)}〜${md(x.to)} ${esc(x.title)}">${narrow ? "" : `<span>${esc(x.title)}</span>`}</div>
        ${narrow ? `<span class="gt-lbl" data-phase="${i}" style="${l + w > 70 ? `right:${100 - l + 1}%` : `left:${l + w + 1}%`}">${esc(x.title)}</span>` : ""}</div>`; }).join("")}
      <div class="gt-now" style="left:${P(today())}%"><span>今天</span></div>
      <div class="gt-exam" style="left:${P(exam)}%"><span>考试</span></div>
    </div>
    ${(mp.milestones || []).length ? `<div class="aip-ms">${mp.milestones.map((m) => `<span class="${m.d < today() ? "past" : ""}">◆ ${md(m.d)} ${esc(m.text)}</span>`).join("")}</div>` : ""}
    ${sel ? `<div class="aip-ph-card"><div class="aip-ph-h"><b>${esc(sel.title)}</b>${bookTags(sel.books)}<span class="sp"></span><span class="small muted">${md(sel.from)} 〜 ${md(sel.to)}</span></div>
      <div class="aip-ph-m"><span>平日 <b>${sel.mins || "—"}</b> 分钟/天</span><span>周末 <b>${sel.minsWeekend || "—"}</b> 分钟/天</span></div>
      <ul class="aip-goals">${sel.goals.map((g) => `<li>${esc(g)}</li>`).join("")}</ul></div>` : ""}
    ${mp.habits?.length ? `<div class="aip-habits"><b>每天的习惯</b>${mp.habits.map((h) => `<span>✓ ${esc(h)}</span>`).join("")}</div>` : ""}
    ${tipsHtml(mp)}`;
}

let tab = null, busy = "";
export function planHtml() {
  const A = aiPlan(), canGen = ENV.api != null;
  tab ||= "day";
  const P0 = { day: dayPlan(), week: weekPlan(), month: monthPlan(), master: A.master };
  const dp = P0.day, nDone = dp ? dp.tasks.filter(taskDone).length : 0;
  const tabs = `<div class="aip-tabs">${TABS.map(([k, v]) => `<button data-aipt="${k}" class="${tab === k ? "on" : ""}">${v}${k === "day" && dp ? ` ${nDone}/${dp.tasks.length}` : ""}${!P0[k] ? `<span class="muted"> ·未做</span>` : ""}</button>`).join("")}</div>`;
  const off = "（要在电脑上打开「本地服务」才能生成）";
  const empty = {
    day: canGen ? `今天还没规划。${A.master ? "" : "建议先做「总规划」，之后每月、每周、每天都照着它排。"}` : `今天还没规划${off}。`,
    week: canGen ? "还没有本周规划。" : `还没有本周规划${off}。`,
    month: canGen ? "还没有本月规划。" : `还没有本月规划${off}。`,
    master: canGen ? "还没有总规划。AI 会看六个科目的全部讲次、你现在的进度和最近的学习时间，排出到考试的阶段时间轴，来不及的话会直说并给出取舍。可以先在下面说说你的情况，例如：平日每天 2 小时、周末 5 小时。" : `还没有总规划${off}。`,
  }[tab];
  const pm = A.pendingMaster;
  const body = busy ? `<div class="empty">AI 正在读你的学习记录和讲次清单，${busy}…</div>`
    : tab === "master" && pm ? masterView(pm.plan, true)
    : P0[tab] ? { day: dayView, week: weekView, month: monthView, master: masterView }[tab](P0[tab]) : `<div class="empty">${empty}</div>`;
  const drift = driftInfo();
  const any = A.master || P0.month || P0.week || dp;
  return `<section class="aip"><div class="aip-head"><div class="section-t">学习规划</div>${tabs}</div>
    ${pm ? `<div class="aip-banner"><span>AI 建议改总规划：${esc(pm.note)}</span><span class="sp"></span>${tab !== "master" ? `<button class="link" data-aipt="master">看看</button>` : ""}<button class="act" id="pmYes">采用</button><button class="link" id="pmNo">不改</button></div>` : ""}
    ${drift ? `<div class="aip-banner ${drift.kind}"><span>${esc(drift.text)}</span><span class="sp"></span>${canGen ? `<button class="act" id="driftGo" data-ask="${esc(drift.ask)}">让 AI 调整</button>` : ""}</div>` : ""}
    <div id="aipBody">${body}</div>
    ${canGen ? `<div class="aip-in"><textarea id="aipWish" rows="1" placeholder="${any ? "有新情况？跟 AI 说一声（例：下周出差三天 / 民法太慢了）" : "每天能学多久？（可不填）"}"></textarea>
      <div class="aip-btns">${any ? `<button class="aip-btn primary" id="aipAdj" ${busy ? "disabled" : ""} title="AI 判断影响到哪几层（今天 / 本周 / 本月 / 总规划），只改需要改的">调整规划</button>` : ""}
      <button class="aip-btn ${any ? "" : "primary"}" id="aipGo" ${busy ? "disabled" : ""}>${P0[tab] ? "重做" : "生成"}${NAME[tab]}</button></div></div>` : ""}
    ${A.changes?.length ? `<details class="aip-log"><summary class="muted">调整记录（${A.changes.length}）</summary>${A.changes.slice().reverse().map((ch) => `<div><span class="muted">${md(ch.d)}</span> ${esc(ch.note)}${ch.levels?.length ? `<span class="muted"> · 改了${ch.levels.map((l) => NAME[l]).join("、")}</span>` : ""}</div>`).join("")}</details>` : ""}
  </section>`;
}

const BUSY = { master: "排到考试的总规划（要一分钟左右）", month: "排本月", week: "排本周", day: "排今天", adjust: "判断这个情况要改哪几层" };
async function askPlan(scope, wish) {
  const context = await planContext();
  const r = await fetch(apiUrl("/api/plan"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, context, wish, exam: examDate() }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `服务器返回 ${r.status}`);
  return d.plan;
}
function putLevel(k, j, wish) {
  const A = aiPlan(), v = { ...NORM[k](j), wish, t: Date.now() };
  if (k === "day") { // 重新调整时，已完成的任务保留在前面
    const kept = dayPlan()?.tasks.filter(taskDone).map((x) => ({ ...x, done: true })) || [];
    v.tasks = [...kept, ...v.tasks.filter((x) => !kept.some((y) => y.text === x.text))];
  }
  A[k] = v;
}
const atHome = () => location.hash.replace(/^#\/?/, "") === "";
async function run(scope, wish = "") {
  busy = BUSY[scope]; if (scope !== "adjust") tab = scope; rerender();
  let err = "";
  try {
    const j = await askPlan(scope, wish), A = aiPlan();
    if (scope === "adjust") {
      const levels = ["day", "week", "month", "master"].filter((k) => j[k] && typeof j[k] === "object");
      if (!levels.length) throw new Error("AI 觉得不需要改规划：" + str(j.note));
      for (const k of levels.filter((k) => k !== "master")) putLevel(k, j[k], wish);
      if (levels.includes("master")) A.pendingMaster = { plan: { ...NORM.master(j.master), wish, t: Date.now() }, note: str(j.note), t: Date.now() };
      (A.changes ||= []).push({ t: Date.now(), d: today(), text: wish, note: str(j.note) || "调整规划", levels });
      A.changes = A.changes.slice(-50);
      tab = levels.find((k) => k !== "master") || "master";
    } else {
      putLevel(scope, j, wish);
      if (scope === "master") delete A.pendingMaster;
    }
    X.save();
  } catch (e) { err = e.message; }
  busy = "";
  rerender();
  if (err && X.$("#aipBody")) X.$("#aipBody").insertAdjacentHTML("afterbegin", `<div class="empty aip-err">规划失败：${esc(err)}</div>`);
  return !err;
}
function rerender() { const w = X.$("#aipWrap"); if (w && atHome()) w.innerHTML = planHtml(); }

let autoTried = "";
// 首页画好之后调用：绑定按钮；有总规划的话每天第一次打开自动补齐缺的层（本月 → 本周 → 今天）
export function bindPlan() {
  const wrap = X.$("#aipWrap"); if (!wrap) return;
  wrap.onclick = (e) => {
    const tb = e.target.closest("[data-aipt]"); if (tb) { tab = tb.dataset.aipt; selPhase = null; return rerender(); }
    const ph = e.target.closest("[data-phase]"); if (ph) { selPhase = +ph.dataset.phase; return rerender(); }
    const ck = e.target.closest("[data-aip]"); if (ck && !ck.disabled) { const t = dayPlan().tasks[ck.dataset.aip]; t.done = !t.done; aiPlan().day.t = Date.now(); X.save(); return rerender(); }
    if (busy) return;
    const wish = () => X.$("#aipWish")?.value.trim() || "";
    if (e.target.closest("#aipGo")) return run(tab, wish());
    if (e.target.closest("#aipAdj")) { if (!wish()) { X.$("#aipWish").focus(); X.$("#aipWish").placeholder = "先说说是什么新情况"; return; } return run("adjust", wish()); }
    const dg = e.target.closest("#driftGo"); if (dg) return run("adjust", dg.dataset.ask + (wish() ? "\n" + wish() : ""));
    const A = aiPlan();
    if (e.target.closest("#pmYes")) { A.master = A.pendingMaster.plan; A.master.t = Date.now(); delete A.pendingMaster; X.save(); return rerender(); }
    if (e.target.closest("#pmNo")) { delete A.pendingMaster; (A.changes ||= []).push({ t: Date.now(), d: today(), text: "", note: "没有采用总规划的修改建议", levels: [] }); X.save(); return rerender(); }
  };
  if (ENV.api != null && aiPlan().master && !busy && autoTried !== today()) { autoTried = today(); autoFill(); }
}
async function autoFill() {
  for (const k of ["month", "week", "day"]) {
    if ({ month: monthPlan, week: weekPlan, day: dayPlan }[k]()) continue;
    if (!(await run(k)) || !atHome()) return;
  }
}
// 首页「今天」那一栏用：今天规划了多少分钟
export const plannedToday = () => { const dp = dayPlan(); return dp ? { mins: dp.tasks.reduce((n, t) => n + t.mins, 0), done: dp.tasks.filter(taskDone).length, all: dp.tasks.length } : null; };
