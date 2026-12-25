# Baku 2026

本地正赛回放在 `../output/race/Baku-2026.html`。用 Chrome 或 Edge 打开，需要 WebGL 2。所有播放资源都嵌在文件中，说明页上的参考链接才会访问网络。

## 观看

- 点「观看正赛」从起步开始，点「最后一圈」切到维斯塔潘的车载机位。
- 点排名塔或车顶标签选择车手。点已退赛的车手会跳回其退赛前约 14 秒。退赛后短暂保留画面，随后切回领跑者。
- 拖动时间轴，或按 J 选择关键时刻。黄条表示安全车时段。方向键左右跳 10 秒，上下切换圈次。空格暂停或继续。
- C 在转播、尾随、车载、座舱、航拍、前方跟拍之间轮换。车载和座舱可拖动转头。G 放大赛道图，H 隐藏界面，M 切换合成引擎声，F 全屏。
- 回放延续到最后一台完赛车过线。计时塔在全部赛车完赛后切换为含罚时的最终排名。
- `Baku-Preview.mp4` 是播放器的 20 秒无声选段。片尾放慢了冲线镜头。

## Blender

`Baku-2026.blend` 用 Blender 5.3 制作，25 fps，首帧为发车。空格播放，时间轴上有安全车和最后一圈等标记。默认跟拍 RUS，每台车都有 Chase、Onboard 相机，按车手缩写在大纲中搜索。浏览器提供额外机位、车身文字、赛道广告纹理、动态胎色、计时塔与音效。原生工程保留模型和关键帧，材质使用顶点色，车轮显示起步胎色。播放慢时可以用实体着色和跳帧同步。

## 数据与边界

- [OpenF1](https://openf1.org/docs/) 2026 阿塞拜疆正赛 session 11377。使用 22 位车手的定位和车辆数据、逐圈计时、轮胎、进站、赛会消息及完赛成绩。
- [FIA Race History Chart](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racehistorychart_v01.pdf) 校准首圈及完赛时间。[F1 最终成绩](https://www.formula1.com/en/results/2026/races/1295/azerbaijan/race-result) 核对完赛排名和罚时。
- [参考项目](https://github.com/osadavc/vegas-gp-2026-replay) 提供交互灵感。本项目单独生成巴库赛道、建筑、车辆与浏览器播放器。
- 取 36 个干净的飞驰圈按弧长拟合三维路线，计时距离归一到 6003 米。投影车手定位，结合车速修正跳点，再按计时线过线时刻约束，输出每秒 5 个样本，渲染时连续插值。车速、挡位、油门、刹车来自车手遥测。画面中的排名和间距依据回放位置估算。
- 公共位置流有大量共线样本。车辆横向间距、发车格、进站车位、车辆退出过程、事故位置、车身朝向和转向采用近似。安全车阶段通过旗标、时间轴和车阵速度表现，未单独建模安全车或碰撞损伤。街景、赛车、广告和光线为艺术化重建，非实况录像或测绘资产。

## 重建

在包含 `race` 目录的工作区根目录执行。正赛建模工具随源码保存在 `race/src/mesh`。使用 Python 3.12、NumPy、SciPy、requests、PyMuPDF、Node 24 和 Blender 5.3。已经缓存本次输入时跳过数据下载。首次安装依赖或下载计时数据需要网络，观看成品无需这些环境。

```powershell
python -m pip install --target race/.vendor numpy scipy requests pymupdf
npm.cmd ci --prefix race
python race/src/getdata.py
python race/src/getdata.py location
python race/src/getdata.py car_data
python race/src/course.py
python race/src/prepare.py
python race/src/qa.py
& 'D:/工具/blender.exe' --background --factory-startup --python-exit-code 1 --python race/src/model.py
& 'D:/工具/blender.exe' --background output/race/Baku-2026.blend --python-exit-code 1 --python race/src/check_blend.py
node race/src/pack.mjs
```

重建会覆盖同名成品，手工修改工程后请另存。
