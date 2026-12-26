// 现在实际用的 AI 模型（「同步与设置」里显示）+ Gemini 出了新系列时首页的提醒（换不换由本人决定）。
// 自动跟最新版的规则在 tools/models.mjs；要开着本地服务才有。
import { ENV, apiUrl } from "./store.js?v=af7f415c75";

let X, memo = null;
export function initModels(ctx) { X = ctx; }
async function get(force) {
  if (ENV.api == null) return null;
  if (!force && memo && Date.now() - memo.at < 10 * 60e3) return memo.d;
  try {
    const r = await fetch(apiUrl("/api/models")); if (!r.ok) return r.status === 404 ? { old: true } : null; // 本地服务还是更新前的程序
    memo = { at: Date.now(), d: await r.json() }; return memo.d;
  } catch { return null; }
}
// claude-opus-5-6 → Claude Opus 5.6；gemini-4-neon-high → Gemini 4 Neon (High)
export const niceModel = (id) => {
  const p = String(id || "").split("-"), up = (s) => s[0].toUpperCase() + s.slice(1);
  if (p[0] === "claude") return `Claude ${up(p[1] || "?")} ${p.slice(2).filter((x) => /^\d{1,2}$/.test(x)).join(".")}`.trim();
  if (p[0] === "gemini") { const e = p.pop(), v = p.filter((x) => /^\d/.test(x)).join("."), f = p.slice(1).filter((x) => !/^\d/.test(x)).map(up).join(" "); return ["Gemini", v, f, `(${up(e)})`].filter(Boolean).join(" "); }
  return id;
};
const day = (t) => t ? new Date(t).toLocaleDateString("sv-SE") : "";

// 「同步与设置」里的一节
export async function modelSection(el) {
  if (!el) return;
  const d = await get(true); if (!el.isConnected) return;
  if (d?.old) { el.innerHTML = `<p class="small muted">本地服务还是更新前的程序。关掉再开一次，这里就会显示现在实际用的版本。</p>`; return; }
  if (!d) { el.innerHTML = `<p class="small muted">开着本地服务时，这里显示现在实际用的是哪个版本。</p>`; return; }
  const row = (x, extra) => `<tr><th>${X.esc(x.use)}</th><td>${X.esc(niceModel(x.id))}${extra}</td></tr>`;
  el.innerHTML = `<table class="kv">
      ${d.claude.map((x) => row(x, x.at ? (x.since ? ` <span class="muted small">${day(x.since)} 起</span>` : "") : ` <span class="muted small">上次记录的版本；下次用到时自动换成最新版</span>`)).join("")}
      ${d.gemini.map((x) => row(x, x.next !== x.id ? ` <span class="muted small">下次用到时换成 ${X.esc(niceModel(x.next))}</span>` : x.since ? ` <span class="muted small">${day(x.since)} 起</span>` : "")).join("")}</table>
    <p class="small muted">自动用最新版：Claude 一出新版就跟着换（Claude 桌面版要保持更新）；Gemini 每天查一次，同系列有更新的版本就换${d.checkedAt ? `（上次查：${day(d.checkedAt)}）` : ""}。新版出错时自动退回上一个能用的版本。</p>
    ${d.log.length ? `<details class="small"><summary class="muted">换过的记录（${d.log.length}）</summary>${d.log.map((x) => `<div><span class="muted">${day(x.t)}</span> ${X.esc(niceModel(x.from))} → ${X.esc(niceModel(x.to))}</div>`).join("")}</details>` : ""}`;
}

// 首页：Gemini 有没见过的新系列时提醒一次
export async function modelNotice() {
  const at = location.hash, d = await get();
  if (!d?.fresh?.length || location.hash !== at || document.querySelector(".md-new")) return;
  const f = d.fresh[0], box = document.createElement("div");
  box.className = "aip-banner md-new";
  box.innerHTML = `<span>Gemini 出了新系列：<b>${X.esc(niceModel(f.id))}</b>。只看名字判断不出是不是更好，要不要换由你定。</span><span class="sp"></span>
    <button class="link" data-r="check">核对教案用它</button><button class="link" data-r="grade">批改用它</button><button class="link" data-r="check,grade">都用它</button><button class="link" data-r="">先不换</button>`;
  X.app.prepend(box);
  box.querySelectorAll("[data-r]").forEach((b) => (b.onclick = async () => {
    const roles = b.dataset.r.split(",").filter(Boolean);
    try {
      const r = await fetch(apiUrl("/api/models"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ family: f.family, roles }) });
      if (!r.ok) throw new Error("没保存成功，再点一次");
      memo = { at: Date.now(), d: await r.json() }; box.remove();
      X.toast(roles.length ? `已换成 ${niceModel(f.id)}，下次用到时生效` : "先不换。以后想换，可以在 Claude Code 里说一声", 3000);
      modelNotice();
    } catch (e) { X.toast(e.message, 3000); }
  }));
}
