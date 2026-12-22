// 数据层：内容（字幕、笔记、导图、卡片、判例、○×、条文）和学习记录。
// - 电脑上本地版（npm start → localhost:4180）：内容走本地 /api；填了令牌就把学习记录同步到 GitHub。
// - 线上版（GitHub Pages）：内容用令牌从私有仓库读取（按文件 sha 缓存在本机），学习记录同步到 GitHub。
//   没有令牌时只能看视频。电脑上开着本地服务的话，搜索、答案练习（AI 批改）借本机服务。
export const ENV = { local: false, api: null }; // api：本地服务的地址（本地版 ""，线上版借本机 http://127.0.0.1:4180，没有 null）
const LOCAL = "http://127.0.0.1:4180";
export const DEFAULT_REPO = "logitlong/shiho-study";
const CONTENT_REF = "main", PROGRESS_REF = "progress", PROGRESS_FILE = "progress.json";
const K = { cfg: "shiho.gh", state: "shiho.state" };

// ---------- 设置 ----------
export function ghCfg() {
  try { const c = JSON.parse(localStorage.getItem(K.cfg)); return c?.token ? c : null; } catch { return null; }
}
export function setGhCfg(c) {
  try { c ? localStorage.setItem(K.cfg, JSON.stringify(c)) : localStorage.removeItem(K.cfg); } catch {}
  remoteSha = null; tree = null;
}

export async function detectEnv() {
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
    try { const h = await fetch("/api/health").then((r) => r.json()); if (h.ok) { ENV.local = true; ENV.api = ""; } } catch {}
  }
  return ENV;
}
// 线上版：电脑上在后台试一下本机服务开没开（Chrome 第一次会问「允许访问本地网络」）
let probing = null; // 正在试本机服务的那次请求；朗读开始前等它一下，免得刚打开页面时先用了浏览器朗读
export const localProbe = () => probing;
export function probeLocal() { return (probing ||= probeOnce().finally(() => (probing = null))); }
async function probeOnce() {
  if (ENV.api != null) return true;
  const touchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches;
  if (touchOnly) return false;
  try {
    const h = await fetch(`${LOCAL}/api/health`, { signal: AbortSignal.timeout(60_000), cache: "no-store" }).then((r) => r.json());
    if (h.ok) ENV.api = LOCAL;
  } catch {}
  return ENV.api != null;
}
// 现在本地服务开没开（顶栏开关用）。开着就把 ENV.api 指过去，关着就清掉
export const touchOnly = () => matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches;
// 偶尔一次没应答（电脑忙、刚从睡眠醒来）不算关了：连续两次没应答才把 ENV.api 清掉，免得朗读等中途掉回浏览器朗读
let missed = 0;
export async function checkLocal() {
  const base = ENV.local ? "" : LOCAL;
  try {
    const h = await fetch(`${base}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) }).then((r) => r.json());
    if (h.ok) { ENV.api = base; missed = 0; return h; }
  } catch {}
  if (ENV.api != null && ++missed < 2) return { ok: true, missed: true }; // 顶栏先照旧显示开着
  ENV.api = null; missed = 0;
  return null;
}
// 关闭本地服务。还有批改在跑时返回 {busy:[...]}，force 才强制关
export async function shutdownLocal(force = false) {
  const r = await fetch(`${ENV.local ? "" : LOCAL}/api/shutdown`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force }) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 409) return d;
  if (!r.ok) throw new Error(d.error || r.status);
  ENV.api = null;
  return { ok: true };
}

// 需要本地服务的接口（搜索、答案练习、AI）
export class NeedLocal extends Error {}
export function apiUrl(path) {
  if (ENV.api == null) throw new NeedLocal("这个功能要在电脑上开着本地服务（npm start）才能用");
  return ENV.api + path;
}

// ---------- GitHub API ----------
async function gh(path, opts = {}) {
  const c = ghCfg();
  if (!c) throw new Error("没有设置令牌");
  const r = await fetch(`https://api.github.com/repos/${c.repo || DEFAULT_REPO}${path ? `/${path}` : ""}`, {
    ...opts, cache: "no-store",
    headers: { Authorization: `Bearer ${c.token}`, "X-GitHub-Api-Version": "2022-11-28",
      Accept: opts.accept || "application/vnd.github+json", ...(opts.body ? { "Content-Type": "application/json" } : {}) },
  });
  if (r.status === 401) throw new Error("令牌无效或已过期（401）");
  if (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0") throw new Error("GitHub 请求太频繁，稍后再试");
  return r;
}
export async function testToken() {
  const r = await gh("");
  if (r.status === 404) throw new Error("找不到仓库（令牌没有 shiho-study 仓库的权限）");
  if (!r.ok) throw new Error(`GitHub 返回 ${r.status}`);
  const j = await r.json();
  if (!j.permissions?.push) throw new Error("令牌只有读取权限，需要 Contents: Read and write");
  return j.full_name;
}
const b64enc = (s) => { const b = new TextEncoder().encode(s); let out = ""; for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(out); };
const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

// 仓库文件列表（一次请求拿到全部文件和 sha）：用来判断每讲有什么内容，也当缓存的版本号
let tree = null;
async function repoTree() {
  return (tree ||= (async () => {
    const r = await gh(`git/trees/${CONTENT_REF}?recursive=1`);
    if (!r.ok) throw new Error(`读取内容列表失败（${r.status}）`);
    const j = await r.json();
    return new Map(j.tree.filter((x) => x.type === "blob").map((x) => [x.path, x.sha]));
  })().catch((e) => { tree = null; throw e; }));
}
// 内容文件：按 sha 缓存在本机（Cache Storage），内容更新后 sha 变了会自动重新下载
const CACHE = "shiho-content-v1";
async function repoText(file) {
  const t = await repoTree();
  const sha = t.get(file);
  if (!sha) return null;
  const key = `https://shiho.cache/${sha}`;
  let cache = null;
  try { cache = await caches.open(CACHE); const hit = await cache.match(key); if (hit) return hit.text(); } catch {}
  const r = await gh(`git/blobs/${sha}`, { accept: "application/vnd.github.raw+json" });
  if (!r.ok) throw new Error(`读取 ${file} 失败（${r.status}）`);
  const text = await r.text();
  try { await cache?.put(key, new Response(text)); } catch {}
  return text;
}
const repoJSON = async (file) => { const t = await repoText(file); return t ? JSON.parse(t) : null; };
export async function clearContentCache() { try { await caches.delete(CACHE); } catch {} tree = null; }

// ---------- 内容 ----------
const EMPTY_INV = { subs: [], notes: [], maps: [], cards: [], cases: [], quiz: [], study: [] };
export async function loadInventory() {
  if (ENV.local) return fetch("/api/inventory").then((r) => r.json()).catch(() => EMPTY_INV);
  if (!ghCfg()) return EMPTY_INV;
  try {
    const t = await repoTree();
    const has = (re) => [...t.keys()].map((p) => p.match(re)?.[1]).filter(Boolean);
    return { subs: has(/^data\/subs\/(.+)\.json$/), notes: has(/^data\/notes\/(.+)\.ja\.md$/), maps: has(/^data\/maps\/(.+)\.md$/),
      cards: has(/^data\/cards\/(.+)\.json$/), cases: has(/^data\/cases\/(.+)\.json$/), quiz: has(/^data\/quiz\/(.+)\.json$/), study: has(/^data\/study\/(.+)\.json$/) };
  } catch { return EMPTY_INV; }
}
export async function loadLecture(id) {
  if (ENV.local) return fetch(`/api/lecture/${id}`).then((r) => r.json());
  if (!ghCfg()) return { subs: [], notes: { ja: "", zh: "" }, map: "", cards: [], cases: null, quiz: null, locked: true };
  const [subs, ja, zh, map, cards, cases, quiz] = await Promise.all([
    repoJSON(`data/subs/${id}.json`), repoText(`data/notes/${id}.ja.md`), repoText(`data/notes/${id}.zh.md`), repoText(`data/maps/${id}.md`),
    repoJSON(`data/cards/${id}.json`), repoJSON(`data/cases/${id}.json`), repoJSON(`data/quiz/${id}.json`)]);
  return { subs: subs?.segments || [], notes: { ja: ja || "", zh: zh || "" }, map: map || "", cards: cards || [], cases, quiz };
}
// AI 学习模式的对话脚本（没有 = null）
// 对话脚本后台生成（server.mjs：严格串行，一次只跑 1 讲）。没开本地服务时都返回 null，调用方静默跳过
const genPost = (p, body) => ENV.api == null ? Promise.resolve(null)
  : fetch(apiUrl(p), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then((r) => r.json()).catch(() => null);
export const studyGen = (id) => genPost("/api/study-gen", { lecture: id }); // 手动：插到队首
export const studyAhead = () => genPost("/api/study-ahead");                 // 自动续杯：开着的科目往后 3 讲，每天最多 3 讲
export const studyJobs = () => ENV.api == null ? Promise.resolve(null) : fetch(apiUrl("/api/study-jobs")).then((r) => r.json()).catch(() => null);
export async function loadStudy(id) {
  if (ENV.local) return fetch(`/api/study/${id}`, { cache: "no-store" }).then((r) => r.json()); // 后台刚生成完的要马上读到
  if (!ghCfg()) return null;
  return repoJSON(`data/study/${id}.json`);
}
export async function loadLawData(id) {
  if (ENV.local) { const r = await fetch(`/api/law/${id}`); if (!r.ok) throw new Error(r.status); return r.json(); }
  if (!ghCfg()) throw new Error("填写令牌后才能看条文");
  const d = await repoJSON(`data/laws/${id}.json`);
  if (!d) throw new Error("没有这部法");
  return d;
}
// 判例索引：本地版服务器现算；线上版读 data/index/cases.json（发布时生成）
export async function loadCasesIndex() {
  if (ENV.local) return fetch("/api/cases").then((r) => r.json());
  if (!ghCfg()) throw new Error("填写令牌后才能看判例");
  return (await repoJSON("data/index/cases.json")) || [];
}

// 体系索引：本地版服务器现算；线上版读 data/index/system.json（发布时生成）
let sysP = null;
export function loadSystem() {
  return (sysP ||= (ENV.local ? fetch("/api/system").then((r) => r.json())
    : ghCfg() ? repoJSON("data/index/system.json") : Promise.reject(new Error("填写令牌后才能看体系图")))
    .catch((e) => { sysP = null; throw e; }));
}
// 论点网（每科一个文件，tools/topics.mjs 生成）：没生成过返回 null
const topicsP = {};
export function loadTopics(subj) {
  return (topicsP[subj] ||= (ENV.local ? fetch(`/api/topics/${subj}`).then((r) => r.json())
    : ghCfg() ? repoJSON(`data/topics/${subj}.json`) : Promise.resolve(null))
    .catch(() => { delete topicsP[subj]; return null; }));
}

// 重点出处表（tools/rank.mjs 生成）：没生成过返回 null
let rankP = null;
export function loadRank() {
  return (rankP ||= (ENV.local ? fetch("/api/rank").then((r) => r.json()) : ghCfg() ? repoJSON("data/index/rank.json") : Promise.resolve(null))
    .then((r) => { if (!r) rankP = null; return r; }, () => { rankP = null; return null; }));
}

// 入试核心讲次队列（tools/core-queue.mjs 生成，四档嵌套）
let coreP = null;
export function loadCore() {
  return (coreP ||= (ENV.local ? fetch("/api/core").then((r) => r.json()) : ghCfg() ? repoJSON("data/index/core.json") : Promise.resolve(null))
    .then((r) => { if (!r) coreP = null; return r; }, () => { coreP = null; return null; }));
}
// 筑波真题解剖伴读（tools/kakomon-gen.mjs 生成；问题文不进仓库，只能借本机服务看）
export async function loadKakomonGuides() {
  if (ENV.api == null) return [];
  try { return await fetch(apiUrl("/api/kakomon-guide")).then((r) => r.json()); } catch { return []; }
}
export async function loadKakomonGuide(id) {
  return fetch(apiUrl(`/api/kakomon-guide/${id}`)).then((r) => r.json());
}

// ---------- 学习记录 ----------
// S = { lectures:{讲id:{pos,dur,done,note,marks,at}}, cards:{"讲id#i":{…}}, quiz:{"讲id#i":{…}}, drafts:{题id:{…}},
//       lawStar:{"法令id:条":{on}}, chat:{讲id:{msgs:[{id,q,a,vt,at,fav}]}}, days:{日期:秒}, aiPlan:{master,month,week,day,…}（见 plan.js）, resetAt, resetSubj:{科目:时间} }
// 每条记录带修改时间 t，合并时各取较新的一份。
// flow：AI 模式「▶ 开始今天」的设置（cfg：档位）和每天的复习计数（d:日期）、真题伴读（kg:题id），见 today.js
// 未修模块（mishu*.js）：只往后追加，不改旧的。键一律以「m:」开头，和既修讲次 id（minpo-001）分开，按科目重置不会碰到；
//   mlogic 逻辑题 / messay 小论文 / mread 教养微单元 / mprep 资格清单・书类 / mrev 未修复习 / mflow 未修控制台设置和每日计数
const COLLS = ["lectures", "cards", "quiz", "drafts", "lawStar", "chat", "study", "srev", "flow",
  "mlogic", "messay", "mread", "mprep", "mrev", "mflow"];
export function norm(s) {
  s ||= {};
  for (const c of COLLS) s[c] ||= {};
  s.days ||= {}; s.resetSubj ||= {};
  for (const [k, v] of Object.entries(s.lawStar)) if (typeof v === "number") s.lawStar[k] = { on: true, t: v };
  return s;
}
export async function loadLocalState() {
  let s = null;
  if (ENV.local) { try { s = await fetch("/api/state").then((r) => r.json()); } catch {} }
  else { try { s = JSON.parse(localStorage.getItem(K.state)); } catch {} }
  return norm(s);
}
export function writeLocalState(S) {
  if (ENV.local) { const body = JSON.stringify(S); return fetch("/api/state", { method: "PUT", headers: { "Content-Type": "application/json" }, body, keepalive: body.length < 60000 }).catch(() => {}); }
  try { localStorage.setItem(K.state, JSON.stringify(S)); } catch {}
}

const snap = new Map();
const keyOf = (o) => { if (!o || typeof o !== "object") return JSON.stringify(o); const { t, ...rest } = o; return JSON.stringify(rest); };
export function stampBaseline(S) {
  snap.clear();
  for (const c of COLLS) for (const [k, v] of Object.entries(S[c] || {})) snap.set(`${c}:${k}`, keyOf(v));
}
export function stamp(S) {
  const now = Date.now();
  for (const c of COLLS) for (const [k, v] of Object.entries(S[c] || {})) {
    if (!v || typeof v !== "object") continue;
    const kk = `${c}:${k}`, j = keyOf(v);
    if (snap.get(kk) !== j) { v.t = Math.max(now, v.t || 0); snap.set(kk, j); }
  }
}
// 重置：resetAt（全部）/ resetSubj[科目]（某个部门法）之前的记录，合并时一律丢掉（不然别的设备会把旧记录同步回来）
const subjOf = (key) => key.match(/^([a-z]+)-\d/)?.[1];
function applyResets(x, R, RS) {
  const out = { ...x };
  for (const c of COLLS) {
    out[c] = Object.fromEntries(Object.entries(x[c]).filter(([k, v]) => {
      const t = v?.t || 0;
      if (R && t <= R) return false;
      const sj = subjOf(k);
      return !(sj && RS[sj] && t <= RS[sj]);
    }));
  }
  return out;
}
export function merge(a, b) {
  a = norm(a); b = norm(b);
  const R = Math.max(a.resetAt || 0, b.resetAt || 0);
  const RS = { ...a.resetSubj };
  for (const [k, v] of Object.entries(b.resetSubj)) RS[k] = Math.max(RS[k] || 0, v);
  a = applyResets(a, R, RS); b = applyResets(b, R, RS);
  const out = { ...a, ...b, days: { ...a.days }, resetSubj: RS };
  if (R) out.resetAt = R;
  for (const c of COLLS) {
    out[c] = {};
    for (const k of new Set([...Object.keys(a[c]), ...Object.keys(b[c])])) {
      const x = a[c][k], y = b[c][k];
      out[c][k] = !x ? y : !y ? x : (y.t || 0) > (x.t || 0) ? y : x;
    }
  }
  for (const [d, n] of Object.entries(b.days)) out.days[d] = Math.max(out.days[d] || 0, n);
  // AI 学习规划（总规划 / 本月 / 本周 / 今天）各层取新的；调整记录合起来
  const pa = a.aiPlan || {}, pb = b.aiPlan || {}, ap = {};
  for (const k of ["master", "month", "week", "day", "pendingMaster", "prevMaster"]) { const x = pa[k], y = pb[k]; const v = (y?.t || 0) > (x?.t || 0) ? y : x; if (v && !(R && (v.t || 0) <= R)) ap[k] = v; }
  if (ap.pendingMaster && (ap.master?.t || 0) > ap.pendingMaster.t) delete ap.pendingMaster; // 别的设备已经重做 / 采用了
  const ch = new Map(); for (const c of [...(pa.changes || []), ...(pb.changes || [])]) ch.set(c.t, c);
  if (ch.size) ap.changes = [...ch.values()].sort((x, y) => x.t - y.t).slice(-50);
  if (Object.keys(ap).length) out.aiPlan = ap; else delete out.aiPlan;
  return out;
}
// 在本机执行重置。subj 为空 = 全部。keepNotes = 保留书签和自己写的笔记（保留的部分算作新记录）
export function resetState(S, subj, keepNotes) {
  const now = Date.now();
  if (subj) S.resetSubj[subj] = now; else S.resetAt = now;
  const hit = (k) => !subj || subjOf(k) === subj;
  const keepCfg = !subj && S.flow?.cfg; // 科目开关・档位・每天讲数是设置，不是进度：全部重置时保留（只清 d:* 每日复习计数、kg:* 真题已读）
  const keepMCfg = !subj && S.mflow?.cfg; // 未修控制台各子线的开关・份量同样是设置
  for (const c of COLLS) {
    if (!subj && c === "lawStar") continue; // 条文标星不算学习进度
    if (c === "drafts" && subj) continue;
    for (const k of Object.keys(S[c])) if (hit(k)) delete S[c][k];
  }
  if (keepNotes) for (const [k, v] of Object.entries(KEEP)) if (hit(k)) S.lectures[k] = { ...v, pos: 0, dur: 0, done: false, t: now + 1 };
  if (keepNotes) for (const [k, v] of Object.entries(KEEP_CHAT)) if (hit(k)) S.chat[k] = { ...v, t: now + 1 };
  if (!subj) for (const [k, v] of Object.entries(KEEP_STAR)) S.lawStar[k] = { ...v, t: now + 1 };
  if (keepCfg) S.flow.cfg = { ...keepCfg, t: now + 1 };
  if (keepMCfg) S.mflow.cfg = { ...keepMCfg, t: now + 1 };
  return S;
}
let KEEP = {}, KEEP_STAR = {}, KEEP_CHAT = {};
// resetState 之前先记下要保留的
export function prepareReset(S, keepNotes) {
  KEEP = {}; KEEP_STAR = { ...S.lawStar }; KEEP_CHAT = keepNotes ? JSON.parse(JSON.stringify(S.chat)) : {};
  if (keepNotes) for (const [k, v] of Object.entries(S.lectures)) if (v.note || v.marks?.length) KEEP[k] = { note: v.note || "", marks: v.marks || [] };
}

// ---------- 同步到 GitHub（progress 分支的 progress.json） ----------
let remoteSha = null;
export const sync = { state: "off", at: 0, error: "", onChange: () => {} };
function setSync(state, error = "") { sync.state = state; sync.error = error; if (state === "ok") sync.at = Date.now(); sync.onChange(); }

async function pullRemote() {
  const r = await gh(`contents/${PROGRESS_FILE}?ref=${PROGRESS_REF}`);
  if (r.status === 404) { remoteSha = null; return null; }
  if (!r.ok) throw new Error(`读取学习记录失败（${r.status}）`);
  const j = await r.json();
  remoteSha = j.sha;
  let text = j.content ? b64dec(j.content) : "";
  if (!text && j.size) { const b = await gh(`git/blobs/${j.sha}`).then((x) => x.json()); text = b64dec(b.content); }
  return text ? JSON.parse(text) : null;
}
async function pushRemote(S) {
  const body = { message: `学习记录 ${new Date().toLocaleString("zh-CN")}`, content: b64enc(JSON.stringify(S)), branch: PROGRESS_REF };
  if (remoteSha) body.sha = remoteSha;
  const r = await gh(`contents/${PROGRESS_FILE}`, { method: "PUT", body: JSON.stringify(body) });
  if (r.status === 409 || r.status === 422) return "conflict";
  if (r.status === 404) throw new Error("仓库里没有 progress 分支");
  if (!r.ok) throw new Error(`上传学习记录失败（${r.status}）`);
  remoteSha = (await r.json()).content.sha;
  return "ok";
}
// 拉取 → 合并 → 需要的话上传。返回本机记录是否被远端改动
let busy = null;
export function syncNow(getS, setS) {
  if (!ghCfg()) { setSync("off"); return Promise.resolve(false); }
  if (busy) return busy.then(() => syncNow(getS, setS));
  busy = (async () => {
    setSync("syncing");
    try {
      for (let i = 0; i < 3; i++) {
        const remote = await pullRemote();
        const local = getS();
        const merged = remote ? merge(local, remote) : local;
        const changedLocal = JSON.stringify(merged) !== JSON.stringify(local);
        if (changedLocal) setS(merged);
        const needPush = !remote || JSON.stringify(merged) !== JSON.stringify(norm(remote));
        if (!needPush) { setSync("ok"); return changedLocal; }
        if ((await pushRemote(merged)) === "ok") { setSync("ok"); return changedLocal; }
      }
      throw new Error("同步冲突，稍后会再试");
    } catch (e) { setSync("error", e.message); return false; }
    finally { busy = null; }
  })();
  return busy;
}
