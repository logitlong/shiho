// 日语朗读：开着本地服务时用 Edge 神经语音（/api/tts，服务器缓存 mp3），否则（手机・线上版）用浏览器自带的日语朗读。
// speak() 返回 Promise，读完（或被 stopSpeak 打断）时 resolve；同时只读一个。
import { ENV, apiUrl, localProbe } from "./store.js?v=af7f415c75";

let audio = null, token = 0, pending = null, cut = null; // pending：正在读的那一句的 resolve，打断时先 resolve，免得 await speak() 永远等着
export const ttsKind = () => (ENV.api != null ? "edge" : "speechSynthesis" in window ? "browser" : "");
// 朗读用的文字：去掉 Markdown 记号、时间点、【補足】标记
export const plain = (s) => String(s || "").replace(/\[\d{1,2}:\d{2}(?::\d{2})?\]/g, "").replace(/[*_`#>]/g, "").replace(/【補足】/g, "").replace(/\s+/g, " ").trim();

export function stopSpeak() {
  token++;
  const r = pending; pending = null; r?.();
  if (audio) { audio.pause(); audio.onended = audio.onerror = null; audio = null; }
  const c = cut; cut = null; c?.(); // 让正在等的那次神经语音也收尾
  try { speechSynthesis.cancel(); } catch {}
}
export function speak(text, { rate = 1 } = {}) {
  stopSpeak();
  const my = token, t = plain(text);
  if (!t) return Promise.resolve();
  return new Promise(async (res) => {
    let settled = false;
    const resolve = () => { if (settled) return; settled = true; if (pending === resolve) pending = null; res(); };
    pending = resolve;
    // 刚打开页面、还在试本机服务时，先等它（最多 3 秒）再决定用哪种声音
    const p = ENV.api == null && localProbe();
    if (p) await Promise.race([p, new Promise((r) => setTimeout(r, 3000))]);
    if (my !== token) return resolve();
    if (ttsKind() !== "edge") return browserSay(t, rate, my).then(resolve);
    // 神经语音合成偶尔失败一次（网络抖动）：先重试一次，两次都不行才用浏览器朗读
    for (let i = 0; i < 2; i++) {
      const r = await playEdge(t, rate, my, i);
      if (r !== "fail" || my !== token) return resolve();
    }
    console.warn("Edge 神经语音两次都没合成出来，这一句改用浏览器朗读：", t.slice(0, 40));
    browserSay(t, rate, my).then(resolve);
  });
}
// 读完 → "ok"；加载或播放失败 → "fail"；被打断 → "stop"
function playEdge(t, rate, my, retry) {
  return new Promise((done) => {
    if (my !== token) return done("stop");
    const a = (audio = new Audio(apiUrl(`/api/tts?text=${encodeURIComponent(t.slice(0, 1500))}${retry ? `&r=${Date.now()}` : ""}`)));
    a.playbackRate = rate;
    let over = false;
    const end = (r) => { if (over) return; over = true; a.onended = a.onerror = null; if (audio === a) audio = null; if (cut === stop) cut = null; done(my === token ? r : "stop"); };
    const stop = () => end("stop");
    cut = stop;
    a.onended = () => end("ok");
    a.onerror = () => end("fail");
    a.play().catch((e) => end(e?.name === "AbortError" ? "stop" : "fail"));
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
