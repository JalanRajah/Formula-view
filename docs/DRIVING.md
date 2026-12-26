# 车手视角与赛道全景

[第 27 圈全景](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=2820&camera=map) · [重启进 1 号弯](https://jalanrajah.github.io/Formula-2026Baku/?driver=43&t=4058&camera=tcam) · [哈贾尔跟随皮亚斯特里](https://jalanrajah.github.io/Formula-2026Baku/?driver=6&t=4619&camera=tcam) · [拉塞尔下坡](https://jalanrajah.github.io/Formula-2026Baku/?driver=63&t=5845.4&camera=cockpit) · [维斯塔潘冲刺](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=5878&camera=tcam)

链接打开后按空格播放。尝试以 0.5 倍速看 1 号弯。3 是车载，1 是驾驶舱，2 是头盔，8 是航拍，0 是赛道全景。画中画开启时点击小窗可互换镜头。

## 如何看待画面中的精度

[OpenF1 的 location 说明](https://openf1.org/docs/#location)提示横向分辨率不足。对 22 名车手在回放时间窗内的 433,861 个定位样本重新投影，起步后最初 10 秒内 946 个点到共同路线的最大距离只有 22.31 厘米，无法分辨左右两列发车位。剔除起步与进站窗口后，424,986 个样本中有 95% 离共同路线不超过 12 厘米。见原始统计。

- FIA 和 OpenF1 提供计时与车况。原有比赛进度、过线顺序、转速、速度、档位、油门和制动信号全部保留。制动信号能确认刹车状态，无法表示踏板压力。仪表和动画显示的是重采样后的数据。
- `scripts/racing_line.py` 逐车逐圈根据弯道方向、可用宽度、附近的速度低点、刹车与加速时机估计外侧制动、内侧弯心和出弯放宽的过程。城堡段限制横移，连续弯共同拟合。发车、并排、车距很小、安全车和进站有保护区。少数有实拍依据的场景另行约束左右关系，再做间距检查。所有横向米数均为估算。
- `src/data.ts` 取轨迹前后的位置计算朝向与曲率，按车速调整平滑时间。前轮按轴距、前轮距和内外轮差计算，方向盘使用估算的 10.8 倍传动比。高精度模型保留双臂关节，让手腕位置跟随握把。驾驶舱和头盔视角随转弯方向与纵向加速度轻微偏转。以上动作均无车手专属方向盘角度或头部跟踪实测。
- 公开的车况样本没有可用的直道模式开关。按 [FIA 赛道图第 2 页](https://www.fia.com/system/files/decision-document/2026_azerbaijan_grand_prix_-_competition_notes_-_circuit_map_pit_lane_drawing_emergency_exits_map_and_red_zone.pdf) 正常抓地条件，前后翼只在 19 号弯后 45 米进入主直道的区间以及 2 号弯后 110 米至 3 号弯的区间估算开启。精确关闭位置与驾驶员指令未知，模型按刹车、油门、速度及入弯距离收翼。安全车期间、维修区和起步至首次进入第二段前保持关闭。这里的直道模式与超车用的电能部署分开处理。
- 事故车的进度沿用原定位投影。未模拟碰撞动力学、车体破损、完整缓冲区路径或真实墙面擦碰。没有增加虚构的超车、换位或额外罚时。

## 本次核对的实拍与赛会材料

只将公开图片、视频的带时间码预览帧和文字资料作为建模参考。没有取得全场连续车载，不能逐帧还原所有操作。下表中的视频时间属于各自的节目，剪辑与慢动作会改变它们和回放时钟的关系。工程没有收录外部转播画面或音轨。

| 场景 | 实拍与记录 | 回放处理 |
| --- | --- | --- |
| 首圈 | [Sky Sport 首圈](https://video.sky.it/sport/formula1/video/f1-gp-baku-partenza-primo-giro-video-1127316) 与 [F1 起步车载](https://www.formula1.com/en/video/2026-azerbaijan-grand-prix-best-race-start-onboards.1877419698525928548) | 检查双列发车、直道车群和入 1 号弯。保留原来的发车格和密集车群约束。 |
| 第 36 圈重启 | [Sky Sport 重启](https://video.sky.it/sport/formula1/video/f1-gp-baku-incidente-ripartenza-video-1127328) 01:00–01:05 的航拍与 01:20 以后的车载预览、[SRF 航拍](https://www.srf.ch/sport/motorsport/formel-1/gp-aserbaidschan-russell-mit-souveraenem-sieg-nach-rennhaelfte-kracht-s-zweimal)、[FIA 第 66 号裁决](https://www.fia.com/system/files/decision-document/2026_azerbaijan_grand_prix_-_infringement_-_car_43_-_collision_with_car_10_in_turn_1.pdf) | 科拉平托晚刹，从加斯利左侧进入 1 号弯。按裁决调整入弯的相对位置。事故时三车的精确姿态和接触点无法确认。 |
| 第 40 圈 1 号弯 | [F1 皮亚斯特里赛后复盘与实拍](https://www.formula1.com/en/latest/article/certainly-took-me-by-surprise-piastri-reflects-on-azerbaijan-gp-result-after-mistake.6THrL3hQt1nTOMgRqVOfmf) | 皮亚斯特里在哈贾尔左侧防守，双前轮锁死后走宽。入弯时两车都在刹车，出弯时哈贾尔已在加油。轮速下降、胎烟、锁死起止和走宽幅度均为视觉估算。 |
| 第 51 圈 15 至 16 号弯 | [央视黄旗画面](https://tv.cctv.com/2026/09/27/VIDE3bO2bLhlTUFdaePjSvhM260927.shtml)、[FIA 赛后采访](https://www.fia.com/news/f1-2026-azerbaijan-grand-prix-post-race-press-conference-transcript)、[维斯塔潘复盘](https://news.verstappen.com/en/article/6286) | 核对刹车、降挡、左弯与出弯向右展开的顺序。方向盘角度与左右偏移由曲率和遥测估算。 |
| 冲线前 | [Sky Sport 最后一圈](https://video.sky.it/sport/formula1/video/f1-gp-baku-ultimo-giro-video-1127331) 的 [5 秒预览索引](https://videoplatform.sky.it/spritesheet/2026/09/26/1127331/1127331.vtt) 中 01:40–02:15 的直道和车载画面、[F1 分屏冲线](https://www.formula1.com/en/video/2026-azerbaijan-grand-prix-russell-just-holds-off-verstappen-in-drag-race-to-the-line.1877420147695823674)、[RTBF 冲线照](https://www.rtbf.be/article/f1-russell-s-impose-pour-un-dixieme-devant-verstappen-revivez-la-folle-fin-du-grand-prix-d-azerbaidjan-11791023) | 以 F1 画面显示的 19 米差距对齐两车已记录的进度，约束维斯塔潘位于拉塞尔右后方。两车横向偏移和过渡时长是估算值，完赛差仍为 0.196 秒。 |


## 复现与验收

`npm run data` 的顺序为 `race.py`、`racing_line.py`、`analysis_feed.py`。重新生成时应从原始计时构建开始，重复对已修正的二进制数据执行第二步会被拒绝。测试以当前交付的 11377 数据为准。重新抓取时 API 如有修订，应先确认差异再更新校验摘要。

| 回放秒数 | 检查内容 |
| --- | --- |
| 2820.00 | 赛道全景显示 20 辆在场车，顺序前四为 RUS、PIA、VER、HAD。可从维斯塔潘切换到哈贾尔，时钟仍为 47:00。 |
| 2822.88、2849.80 | 维斯塔潘分别转向左弯及右弯，仪表与手臂方向同步变化。 |
| 4059.80 | 第一次安全车结束后，科拉平托位于加斯利左侧。 |
| 4188.00 | 第二次安全车期间，17 个在场标记中 4 个在维修区。 |
| 4622.16 | 哈贾尔车载可见左前方皮亚斯特里锁死。哈贾尔升至第三的官方位置更新在 4629.089 秒。 |
| 5845.40、5850.10、5852.80 | 拉塞尔依次为 6 挡制动、1 挡过弯、3 挡全油门。 |
| 5881.55 | 冲线前两车纵向相差约 19 米，维斯塔潘在拉塞尔右后方。 |

```sh
npm ci
python3 -m pip install -r scripts/requirements.txt
npm test
npm run test:lines
python3 scripts/clearance.py
npm run offline
npm run test:overview
npm run test:overview -- --lines
python3 scripts/record_driving.py
```

使用 Node 24、Python 3、Chromium（可执行文件名 chromium）和 FFmpeg。最后一步导出第 40 圈的静音车载片段。需要验证原始定位统计时先在设定的 F1_CACHE 中准备 OpenF1 缓存，再运行 `python3 scripts/lateral_audit.py`。

本次核对 976 次过线，进度相对计时线的最大偏差为 0.014 米。检查了 11 个车队的 1,122 组手臂姿态。网格复核按采样时刻执行，范围限于详细车模、受检护墙与广告面。

## 赛道全景

原先把通用悬浮名称用作全景定位。高空下车身只有几个像素，相邻车名可能被避让逻辑隐藏，模型也会超出原远裁剪距离。全景现使用独立投影层与足够远的裁剪面，按排名塔、底栏和窗口尺寸决定构图。车辆标记不因车名相互靠近而被删除。点击名字或圆点可切换跟拍，维修区使用方形标记，所选车带外圈。按 N 循环显示全部、当前车和隐藏车名，始终保留位置点。窄屏优先显示选中车手，拥挤时会折叠部分名称。画中画交换机位后，小窗也保留定位点。
