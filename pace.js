// 学习节奏：不问学习者「每天能学多久」，只看真实记录，随时重算（2026-12-22，docs/学习模式改造方案.md「规划自适应」）。
//   一讲多久 = 视频时长 × 速度系数。系数起点 K0 是按 22 讲脚本＋笔记的字数粗估的，每学完一讲就用实际用时往你自己的速度上靠（最近 12 讲）。
//   每天能学多少 = 最近 14 天的实际记录（没学的那天也算 0），记录不够 3 天时直说「还算不出来」，不编日期。
// 数据来源：S.study[讲id].ms（这一讲在 AI 模式里实际花的秒数，study.js 记）、S.days[日期]（全站学习秒数）、
//           S.flow["d:日期"].ls（当天花在主线新课上的秒数）、S.mflow["m:d:日期"].sec（当天花在未修上的秒数）。
// 纯函数，不改学习记录。
import { LECTURE_BY_ID } from "./toc.js?v=91266aca0f";

export const K0 = 2.6;      // 视频 1 分钟 ≈ 学 2.6 分钟（中文讲解・提问・日文笔记精读・日语输出・○× 按内容量粗估）
const W0 = 3 * 38 * 60;     // 起点的分量 = 3 讲视频：学完 3 讲以后主要看你自己的速度
const WIN = 14, MIN_DAYS = 3, ACTIVE = 5 * 60; // 看最近 14 天；至少 3 天有 5 分钟以上的记录才预测
const dk = (d) => d.toLocaleDateString("sv-SE");
export const shift = (day, n) => { const d = new Date(`${day}T00:00:00`); d.setDate(d.getDate() + n); return dk(d); };
export const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 864e5);
const dur = (id) => LECTURE_BY_ID[id]?.dur || 2280;

// 速度系数：最近学完的 12 讲。用时不到视频三成的（点一下就完成・略过的）不算进去
export function speed(S) {
  const L = Object.entries(S.study || {}).filter(([id, v]) => v?.finished && LECTURE_BY_ID[id] && v.ms >= 0.3 * dur(id))
    .sort((a, b) => String(b[1].finished).localeCompare(String(a[1].finished))).slice(0, 12);
  const v = L.reduce((n, [id]) => n + dur(id), 0), m = L.reduce((n, [, x]) => n + x.ms, 0);
  return { k: (K0 * W0 + m) / (W0 + v), n: L.length, own: L.length >= 3 };
}
// 这一讲总共大约几分钟 / 还剩几分钟（学到一半的减掉已经花的；最少留 10 分钟）
export const estMin = (S, id, sp = speed(S)) => Math.max(15, Math.round((dur(id) / 60) * sp.k));
export function leftMin(S, id, sp = speed(S)) {
  const v = S.study?.[id];
  if (v?.finished) return 0;
  const all = estMin(S, id, sp);
  return Math.max(Math.min(10, all), all - Math.round((v?.ms || 0) / 60));
}
// 最近 14 天的真实学习量（到昨天为止；今天还没过完，不拿来拉低平均）。第一次学习还不到 14 天的，从第一天算起
export function recent(S, today) {
  const first = Object.keys(S.days || {}).filter((d) => S.days[d] >= 60).sort()[0];
  const n = first ? Math.max(0, Math.min(WIN, daysBetween(first, today))) : 0;
  const list = Array.from({ length: n }, (_, i) => shift(today, i - n));
  const all = list.map((d) => S.days[d] || 0), act = all.filter((x) => x >= ACTIVE).sort((a, b) => a - b);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const lec = list.map((d) => S.flow?.[`d:${d}`]?.ls || 0);
  const per = n ? sum(all) / n / 60 : 0;
  return {
    n, active: act.length, enough: act.length >= MIN_DAYS,
    perDay: Math.round(per),                                                          // 平均每天（没学的天算 0）
    perActive: act.length ? Math.round(act[act.length >> 1] / 60) : 0,               // 学的那些天，一般学多久（中位数）
    lecPerDay: sum(lec) >= 600 ? sum(lec) / n / 60 : per * 0.8,                        // 其中花在主线新课上的；没有记录时按八成
    mishuPerDay: n ? sum(list.map((d) => S.mflow?.[`m:d:${d}`]?.sec || 0)) / n / 60 : 0,
  };
}
// 这些讲次按现在的真实速度哪天学完。记录不够时 finish = null
export function forecast(S, today, ids, r = recent(S, today), sp = speed(S)) {
  const mins = ids.reduce((n, id) => n + leftMin(S, id, sp), 0);
  if (!mins) return { mins: 0, finish: today, days: 0 };
  if (!r.enough || r.lecPerDay < 1) return { mins, finish: null, days: null };
  const days = Math.ceil(mins / r.lecPerDay);
  return { mins, days, finish: days > 3650 ? null : shift(today, days), slow: days > 3650 };
}
// 要赶上某个日期，平均每天要学几分钟
export const needPerDay = (mins, today, end) => Math.ceil(mins / Math.max(1, daysBetween(today, end)));
// 今天的参考量：你学的那些天一般学多久，再多一成；没有记录时先给 30 分钟。只是参考，随时可以停
export const suggestMin = (r) => (r.enough ? Math.max(15, Math.min(480, Math.round((r.perActive * 1.1) / 5) * 5)) : 30);
export const hm = (m) => (m < 60 ? `${Math.round(m)} 分钟` : m < 600 ? `${(m / 60).toFixed(1).replace(/\.0$/, "")} 小时` : `${Math.round(m / 60)} 小时`);
