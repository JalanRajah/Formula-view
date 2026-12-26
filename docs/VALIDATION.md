# V12 构建与回放验收

在全新检出的工作区执行 `npm ci`、`npm run offline`，核对上游文件的 SHA-256 并生成静态目录和单文件回放。`npm test` 检查比赛数据和计时。`npm run test:environment` 与 `npm run test:engines` 检查场景和引擎声。

[无线电验收记录](RADIO.md#v12-验收记录) 覆盖转播与车手频道、语音区间、音量及回放同步。`npm run test:radio` 使用 Chromium 检查媒体行为，`python3 scripts/test_radio_layout.py` 检查字幕布局。以下按版本保留各项测试的条件与范围。

# V9 无线电随主机位播放

- 在 12 个主机位、22 名车手和 23 个正赛片段的 6,072 种组合下检查播放范围、时钟和跳转目标。时间及场次检查另覆盖赛前、赛后与直播记录链接。
- 完整三维构建在 Chromium 中检查转播与车载两种画面，切换车手、字幕、波形和播放列表。另测 20 种窗口宽度。
- 独立媒体测试使用真实 F1 录音，检查切换频道、预加载、静音、跟拍、退赛、主动单听和断网。主播放器声音测试保留比赛时钟和媒体播放，在第一帧后跳过 GPU 绘制，以避免软件渲染帧耗时超过整段通话。不能据此推算真实设备帧率和原站媒体访问状况。

```sh
npm run offline
npm run test:radio
python3 scripts/check_tr_replay.py
python3 scripts/check_tr_live.py
python3 scripts/test_radio_layout.py
```

# V8 车队无线电

在项目根目录安装依赖后执行。数据校验和 3D 截图无需联网。原声测试需要访问 F1 Live Timing。网页截图取自 Chromium 加载构建文件后的实际画面，独立音频测试使用同一播放器模块。托管环境的网络和浏览器媒体策略可能影响原声可用性。

```sh
npm run offline
python3 scripts/team_radio.py --check
npm run test:radio
python3 scripts/check_tr_replay.py
python3 scripts/test_radio_layout.py
```

- 核对赛前、赛中、赛后的 31 个文件和 69 个分段提示。验证 23 个跳转入口、车手筛选、收听、暂停、跳句、中英文、静音、自动压低引擎声、倍速、退赛后通话和音源不可用时的处理。
- 通过第 28 圈的完整三维回放检查按 R 开关、计时塔、波形、时间轴、语言、设置和数据页签。用独立界面测试检查窄屏和桌面布局。
- 复测原有计时、走线、引擎和电视导播。赛道、赛车、遥测、维修区与成绩文件沿用 V7。

# V7 场景检查记录

Blender 4.3.2 导出 1,463 个建筑体、13 个立面和屋面原型、11,253 个链接实例。检查使用 glTF 顶点属性的实际边界和实例矩阵。6,003 段道路及维修通道与新增构件的平面包围矩形均无交叉。逐米计算最近外延与主路边缘的距离，最小值 1.218 米。另测 126,063 个路面采样点，地面至少低于沥青 1.144 米。

重新打开总装文件，验证 11,253 个实例的位置、旋转、缩放及对应的 13 组共享网格，并核对 10 张贴图已嵌入文件。

相机在 6 种模式下检查 23,372 个视线采样点。4 号弯后 1,819 至 1,848 米曾出现檐口挡车。调整航拍路径后复测相同片段，并按 0.125 秒间隔抽查全部车手首圈通过这里的视线。最长广告桥或灯头遮挡约 105 毫秒。射线检查使用实心网格，透明网面、树叶和观众贴片未包含。

```sh
npm run test:environment
npm run test:compare
npm run test:cameras
python3 scripts/check_streets.py hud approach t4-roofs castle-chase panorama gate --hud --verify-hud --width 1440 --height 810
```

以下保留 V6 界面和赛况测试记录，V7 另行复测计时、走线、声音、导播和环境。

## V6 检查记录

在项目根目录执行。使用 Node.js 24、Python 3.11 或更高版本和 Chromium。浏览器测试使用系统 chromium 或 Playwright 的 Chromium。

```sh
npm ci
python3 -m pip install -r scripts/requirements.txt
npm run offline
npm test
npm run test:lines
npm run test:engines
npm run test:director
npm run test:streets
npm run test:cameras
npm run test:tower
npm run test:controls
```

| 项目 | 本次检查 |
| --- | --- |
| 比赛 | 22 位车手、976 个有效过线圈次、两次安全车、7 辆退赛，分别核对赛道顺序和赛后排名 |
| 计时塔 | 22 行、22 个车队标志、3 个计时列模式、正常比赛、安全车和方格旗状态 |
| 底栏 | 完整资源包的静态构建通过 320 至 1366 像素宽度的键盘、布局与操作检查 |
| 声音 | 两种资源包各检查了 22 辆车的独立输出、12 种收听机位、静音与退赛截止 |
| 导播 | 566,538 个采样点，共 10,730 个完整镜头，1 倍速下中位数 9.8 秒、最短 5.8 秒 |
| 场景 | 公开版核验 1,368 个建筑轮廓和 126,063 个路面采样点。Blender 4.3.2 可在没有旧目录的情况下重建基础赛车、地标和街区 |

机位射线检查覆盖选定的正赛片段，每种主要转播视角取 5,193 个时刻。长镜头和无人机未命中遮挡物，自动导播遇到 3 次、航拍遇到 17 次短暂遮挡，均符合检查脚本的横幅或灯头条件。该检查不能覆盖任意缩放、手动旋转及所有车手的每一帧。软件 WebGL 验收不代表独立显卡帧率。
