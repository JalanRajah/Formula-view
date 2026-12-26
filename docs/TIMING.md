# 从赛会记录到 WebGL

## 坐标与时间

北京时间 2026 年 9 月 26 日 19:03:51.070 对应 UTC 11:03:51.070、巴库当地时间 15:03:51.070。以 OpenF1 第一圈起始时间加上第一圈与 FIA 表的 0.359 秒差作为零点。赛会广播按秒记录，故部分提示与画面会有小幅偏差。只保留正赛日期的遥测，过滤接口返回的前一天数据。

`scripts/race.py` 从 OpenF1 提取 sessions、drivers、location、car_data、laps、position、pit、stints、race_control、session_result、intervals、weather、overtakes。它按车号分批请求高频接口，使用缓存，并对网络错误进行重试。FIA 两份 PDF 通过 PyMuPDF 的文本框坐标分列。按车手分别累加毫秒计时，将每圈的排序与 Race Lap Chart 对照。成绩页校验前三和罚时，OpenF1 最终分类与全部 15 位完赛车手的累积时间交叉校验。

| 车手 | 赛道完赛时间 | 最终差距 |
| --- | --- | --- |
| George Russell | 1:38:02.143 | 冠军 |
| Max Verstappen | 1:38:02.339 | +0.196 |
| Isack Hadjar | 1:38:12.847 | +10.704 |
| Gabriel Bortoleto | 1:38:36.373 | +44.230，含赛后 10 秒罚时 |

实时排名使用 OpenF1 position 最新记录，发车前用 FIA 排位表。间隔用 intervals，尚未报告或最近一次变更名次后还没收到新间隔时显示横线。高频定位、间隔和比赛控制记录的采样时间不完全一致，个别变化发生后计时塔可能稍后才更新。真实赛道计时顺序保存在 `order`，第 51 圈 BOR、PIA、PER 依次过线，最后一位完赛车手 PER 过线后套用最终分类。退赛车以最后有效运动样本估算退赛时间，遥测终止时从画面移除。BOT 完成 49 圈，列第 16 且标记 DNF，其余 6 位退赛车手未分类。COL 的赛后 10 秒罚时不改变其未分类状态。

## 赛道和车辆

1. 以 Russell 的正常飞驰圈为初始线，将连续正常圈的定位投影到曲线，剔除远离线路的异常点，平滑高程。将闭合弧长归一至 6,003 个计时米。Three.js 世界坐标为东向 X、朝上 Y、朝南 Z。高度来自 OpenF1 z，以终点线为相对零点。
2. 对每位车手独立展开沿线里程，积分轮速，使用中值过滤识别位置跳点，限制修正速度，再用 FIA 实测过线时刻锚定每一圈。赛道图、高程、车辆和机位共用这条线，发车点与计时线分开。实测路程与几何弧长存在小幅差别。
3. OpenF1 的位置大多共线。先建立发车、并排和进站所需的横向间距，再由 `scripts/racing_line.py` 处理正常入弯、出弯与有公开画面佐证的相对站位。固定近距离车辆的左右关系时，允许根据现场画面单独修正第 36 和 40 圈的 1 号弯。详见[车手视角与误差说明](DRIVING.md)。横移不改动纵向比赛进度。
4. 对 36 次有出口事件的维修区通行以及 ALO、COL 进入后退赛的情况拟合旁路。根据静止位置估算车位和换胎时刻。若没有官方停车耗时，界面标为未计时。第 36 圈的共同进站由赛会指令解释，16 台通行，其中只有 LAW 有停车时间。未取得安全车自身的精确定位，画面通过旗标、时间条和真实车阵速度表达，不另行编造安全车轨迹或碰撞损伤。
5. 赛会两次安全车区间以 DEPLOYED 至全场 CLEAR 计算。分别为回放时间 00:54:13.930–01:07:22.930 和 01:08:48.930–01:15:01.930。全车通过维修区指令为 01:08:51.930，恢复主直道指令为 01:11:30.930。
6. 回放在 5923.543 秒结束。完赛车过线后短暂外推，便于连续观看。到达终点时，画面定格在冠军过线瞬间，计时塔与成绩抽屉显示最终分类。

## 文件格式

`public/data/track.json` 每行保存东向米、北向米、相对高程米、近似半宽米。路面、车库、起终点、护栏、灯杆、树木与看台由 `src/city.ts` 沿线生成。Blender 同步导出独立的可编辑路面参考网格 `course.glb` 及本地缓存 `.cache/course.blend`。

`public/data/race.json` 的 drivers 每项含车号、比赛信息、过线秒数、分段时间、进站、用胎、排名、差距以及 offset 和 size。二进制 `telemetry.bin` 采用小端、每位车手按通道连续存放，5 Hz。每组有 size 个样本，车手块补齐至 4 字节边界。网页以三次插值求位置，线性插值求转速与速度，挡位取当前样本。

| 通道 | 类型 | 单位 |
| --- | --- | --- |
| dist | Float32 | 连续计时米 |
| side | Int16 | 向左为正的厘米 |
| speed | Uint16 | km/h |
| rpm | Uint16 | 转/分钟 |
| gear、gas、brake | 各 Uint8 | 挡位、油门百分比、制动信号 |

制动信号无法代替实际刹车压力。前轮转角按曲率估算，轮胎依据里程滚动，转向盘、头部、翼片、维修动作、车灯、发动机声和环境声均为程序动画或合成。车载环境声按摄像机与附近车辆的距离、相对速度和左右方向调制。

## 详细车型间距修订

退赛车在遥测终止时停止显示，避免将最后一个定位样本继续固定在行车线上。30 号与 43 号并排行驶时，较宽的后轮在插值曲线上短暂接触。为此在 4065.04 秒附近对 30 号的横向拟合加入平滑修正，中心最大 0.08 米，限于前后 2 秒，计算见 `src/data.ts` 中的 Trace.motion。未改计时、纵向里程、车速、排名或赛会记录。

## 比赛数据面板

D 打开逐圈排名，J 打开关键时刻。用 `?driver=3&vs=12&t=5280&camera=tcam&panel=compare` 可以直接核对第 46 圈。七页的 `panel` 参数依次为 `events`、`positions`、`compare`、`laps`、`tyres`、`track` 和 `result`。可通过车手列表改变主车手和对手，点 VS 交换。两人不得相同。按左右方向键移动曲线上的光标，回车跳转，或点右侧表格图标查看数值。

| 11377 正赛第 46 圈 | VER · 3 | ANT · 12 |
| --- | ---: | ---: |
| FIA 过线排名 | 2 | 5 |
| 累计过线 | 1:29:15.482 | 1:29:26.158 |
| 落后领跑者 | 0.523 s | 11.199 s |
| FIA 单圈 | 1:45.271 | 1:45.551 |
| OpenF1 S1 | 37.411 s | 37.551 s |
| OpenF1 S2 | 43.154 s | 42.992 s |
| OpenF1 S3 | 24.706 s | 25.008 s |

VER 该圈比 ANT 快 0.280 秒，两人累计过线相差 10.676 秒。圈末和实时读数代表不同时间。比赛总时长为最后一辆完赛车佩雷兹过线的 1:38:43.543，冠军用时为 1:38:02.143。

- [OpenF1 巴库正赛](https://api.openf1.org/v1/sessions?session_key=11377) 必须与 meeting 1295、circuit 144 匹配。[FIA History Chart](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racehistorychart_v01.pdf#page=10) 提供圈时。[Lap Chart](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racelapchart_v01.pdf) 提供每圈排名，含被套圈的车手。拉塞尔在全部 51 圈末领跑。赛后使用 [F1 分类](https://www.formula1.com/en/results/2026/races/1295/azerbaijan/race-result) 和 session_result。F1COSMOS 11377 作为外部核对链接。网页载入中的示例、其他分站计时和赛事解说均未参与运算。
- [FIA 最快圈表](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racefastestlaps_v01.pdf) 决定每位车手的最快有效圈。删除圈速仍计入实际比赛用时。首圈 OpenF1 分段和计时线起点存在差异。其余有完整分段的圈均校验到 1 毫秒。BEA 第 28 圈、COL 第 36 圈缺少 S1，保留为空值。测速列取 st_speed。迷你分段由 OpenF1 segments_sector 状态编码转换，未明确的状态用灰色。
- [FIA 维修区汇总](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racepitstopsummary_v01.pdf) 覆盖 36 次通行，其中 18 条在 OpenF1 的精度较低。入口时间用出口时间减 FIA 通行时间估算，停车时长取 OpenF1 stop_duration。第 36 圈车阵改道有 16 条完整通行计时，只有 LAW 有明确停车时长。仅通过且配方、胎龄连续时合并两段轮胎记录。
- 每圈用 600 个等距区间反查 5 Hz 的累计里程，端点严格锚定官方时间。圈内差值、横向位置与事故动作均有插值误差。油门、车速和转速插值，档位取前一采样，制动用开关表示。没有编造缺失圈。图中的红线跟随当前回放位置。逐圈排名底色根据两次安全车的起止时间映射至领跑者的圈进度。
- 160 条位置变化源自 OpenF1 overtakes，可能由维修区、退赛或排序更新触发。关键时刻围绕计时、赛会通知与车辆停驶时间选取。1 号弯事故时间近似取第 35 圈末加 5 秒，退赛定位在最后遥测前 10 秒。赛会页显示发车后 125 条原文，含赛后通知。转播频道按 OpenF1 消息发布时间定位。其他机位使用文件名中的本地时间，只播当前车手的公开录音。详见[无线电计时与听译](RADIO.md)。

## 复核步骤

```sh
npm run data
python3 scripts/analysis_feed.py --verify --csv captures-laps.csv
npm test
npm run offline
npm run test:panel
python3 scripts/check_panel.py --deep
python3 scripts/check_panel.py --offline
```

`npm run data` 串行执行轨迹生成和计时补充两个脚本。需要重新联网校验时可将环境变量 `F1_CACHE` 指向空目录，两个步骤使用同一缓存。生成数据后，`npm test` 可离线验证 976 条完整单圈、赛道投影、车辆间距、圈内时间序列、全部逐圈排名、进站与赛后分类。浏览器回归需要 Chromium、Playwright 和 WebGL 2。
