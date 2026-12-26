# 公开版声音

点击播放后启用 Web Audio。音量、引擎、风噪、对手与看台控制位于声音面板。按 M 静音。

`src/motorData.ts` 把独立的遥测副本交给音频线程，避免转移渲染器正在使用的缓存。`src/receiver.ts` 依据车手和镜头设置听音位置。`public/audio/baku.worklet.js` 按转速、油门、挡位与相对位置合成排气脉冲、换挡和风噪，输出立体声。音色属于模拟，未使用实车录音包。

用 `npm run test:engines` 检查全部车手和收听机位。经许可的录音可通过 [资源接口](SOURCES.md) 配置。
