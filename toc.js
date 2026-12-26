// 科目与讲次目录
// 视频：YouTube「司法試験・予備試験合格講座」的公开版播放列表（会员版不能嵌入）
// 讲次列表在 lectures.js（从播放列表生成）。
// 讲次 id：<科目id>-<三位讲次>，例如 kenpo-001。录入后不要改，学习记录按 id 存。
// 入试科目：筑波大学法科大学院 既修者 = 憲法・民法・刑法・民訴・刑訴
// 行政法・会社法・商法：司法考试論文式要考（入试不考），2026-12 加入
import { KENPO, MINPO, KAZOKU, KEIHO, MINSO, KEISO, GYOSEI, KAISHA, SHOHO } from "./lectures.js?v=664c9675aa";

export const SUBJECTS = [
  { id: "kenpo", title: "憲法", zh: "宪法", playlist: "PL_VnGGDz34KSesY7KqjmNiIR3xatmU09F", raw: KENPO },
  { id: "minpo", title: "民法", zh: "民法（总则・物权・债权）", playlist: "PL_VnGGDz34KSMB86xzIGacwCUyN84Qh97", raw: MINPO },
  { id: "kazoku", title: "民法（親族・相続）", zh: "民法（亲属・继承）", playlist: "PL_VnGGDz34KQ8289c-AMm74id5GNLp4Rw", raw: KAZOKU },
  { id: "keiho", title: "刑法", zh: "刑法", playlist: "PL_VnGGDz34KR0BivWeuGkt0eT3Cm3VLBI", raw: KEIHO },
  { id: "minso", title: "民事訴訟法", zh: "民事诉讼法", playlist: "PL_VnGGDz34KSt80HxQk2dWazcnUiRq_Lj", raw: MINSO },
  { id: "keiso", title: "刑事訴訟法", zh: "刑事诉讼法", playlist: "PL_VnGGDz34KQ3Js603seTdUsluRC6lQYE", raw: KEISO },
  { id: "gyosei", nyushi: false, title: "行政法", zh: "行政法", playlist: "PL_VnGGDz34KQuAmQg9zILIWdU2DIEfMsj", raw: GYOSEI },
  { id: "kaisha", nyushi: false, title: "会社法", zh: "公司法", playlist: "PL_VnGGDz34KTA7nEK0loj9WxTd9TzvFjb", raw: KAISHA },
  { id: "shoho", nyushi: false, title: "商法（総則・商行為・手形）", zh: "商法（总则・商行为・票据）", playlist: "PL_VnGGDz34KQoDglnLuVpDJp3q1odLQd3", raw: SHOHO },
];

for (const s of SUBJECTS) {
  s.lectures = s.raw.map(([video, title, dur], i) => ({
    id: `${s.id}-${String(i + 1).padStart(3, "0")}`, n: i + 1, subject: s.id, video,
    title: title.replace(/[、，,\s]+$/, ""), dur,
  }));
  s.dur = s.lectures.reduce((a, l) => a + l.dur, 0);
}
// 入试科目（首页的每日目标、「入试科目」只算这些）
// 入试 6 科的学习顺序：全站只有这一份（主线队列 core.json・传统首页・AI 学习规划・学习指引都用它）
export const CORE_ORDER = ["minpo", "kazoku", "keiho", "kenpo", "minso", "keiso"];
export const NYUSHI_SUBJECTS = SUBJECTS.filter((s) => s.nyushi !== false).sort((a, b) => CORE_ORDER.indexOf(a.id) - CORE_ORDER.indexOf(b.id));
export const LECTURES = SUBJECTS.flatMap((s) => s.lectures);
export const LECTURE_BY_ID = Object.fromEntries(LECTURES.map((l) => [l.id, l]));
export const SUBJECT_BY_ID = Object.fromEntries(SUBJECTS.map((s) => [s.id, s]));
