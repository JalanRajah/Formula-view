# V6 检查记录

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
