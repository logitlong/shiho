// 未修・面接练习（#/m/iv…）：仿 ../面接练习 的结构，专门针对法科大学院（未修）的面接・口述。占位，待实现。
let X, H;
export function initMishuIv(ctx, h) { X = ctx; H = h; }
export async function viewIv(a, b) {
  X.app.innerHTML = `<div class="toc-head">${H.back()}<h1>面接练习</h1></div><div class="empty">制作中</div>`;
}
