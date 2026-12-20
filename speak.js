// 日语朗读：开着本地服务时用 Edge 神经语音（/api/tts，服务器缓存 mp3），否则（手机・线上版）用浏览器自带的日语朗读。
// speak() 返回 Promise，读完（或被 stopSpeak 打断）时 resolve；同时只读一个。
import { ENV, apiUrl } from "./store.js?v=9b13008f6e";

let audio = null, token = 0, pending = null; // pending：正在读的那一句的 resolve，打断时先 resolve，免得 await speak() 永远等着
export const ttsKind = () => (ENV.api != null ? "edge" : "speechSynthesis" in window ? "browser" : "");
// 朗读用的文字：去掉 Markdown 记号、时间点、【補足】标记
export const plain = (s) => String(s || "").replace(/\[\d{1,2}:\d{2}(?::\d{2})?\]/g, "").replace(/[*_`#>]/g, "").replace(/【補足】/g, "").replace(/\s+/g, " ").trim();

export function stopSpeak() {
  token++;
  const r = pending; pending = null; r?.();
  if (audio) { audio.pause(); audio.onended = audio.onerror = null; audio = null; }
  try { speechSynthesis.cancel(); } catch {}
}
export function speak(text, { rate = 1 } = {}) {
  stopSpeak();
  const my = token, t = plain(text);
  if (!t) return Promise.resolve();
  return new Promise((res) => {
    let settled = false;
    const resolve = () => { if (settled) return; settled = true; if (pending === resolve) pending = null; res(); };
    pending = resolve;
    const done = () => { if (my === token) audio = null; resolve(); };
    if (ttsKind() === "edge") {
      audio = new Audio(apiUrl(`/api/tts?text=${encodeURIComponent(t.slice(0, 1500))}`));
      audio.playbackRate = rate;
      audio.onended = done;
      // 服务端合成失败 → 退回浏览器朗读
      audio.onerror = () => { if (my !== token) return resolve(); audio = null; browserSay(t, rate, my).then(resolve); };
      audio.play().catch(() => { if (my === token) browserSay(t, rate, my).then(resolve); else resolve(); });
    } else browserSay(t, rate, my).then(resolve);
  });
}
function browserSay(t, rate, my) {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window) || my !== token) return resolve();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = "ja-JP"; u.rate = rate;
    const v = speechSynthesis.getVoices().find((x) => x.lang === "ja-JP");
    if (v) u.voice = v;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
export const speaking = () => token;
