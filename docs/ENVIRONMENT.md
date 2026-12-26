# V7 巴库街景与赛道路面

[旧城入口对照](https://jalanrajah.github.io/Formula-2026Baku/compare.html#approach) · [城堡段车载](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1365.75&camera=tcam&pip=0) · [15 号弯前跟拍](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1381.67&camera=chase&pip=0)

## 从脚本到画面

| 模块 | 工作内容 |
| --- | --- |
| 地理数据 | `scripts/baku_streets.py` 从所附 BBBike 巴库提取包读取道路、公园、水岸和建筑。通过 OSM 多边形关系拼回 95 个原先遗漏的轮廓，保留庭院，剪掉与独立建筑和赛道预留区重叠的部分。 |
| 建筑 | `scripts/vegas_kit/fronts.py` 复用 Osada 的立面坐标系、拱廊、柱式、旋转体和檐口几何函数，替换网格收集层。`scripts/baku_fronts.py` 按每段立面长度、楼层和朝向排布，修正从北向坐标变换到 Three.js 时的法线方向。 |
| Blender | `scripts/detail_blender.py` 生成 13 个原型，合计 3,508 个三角面。每种原型共享一份网格。生成网页所用的 `fronts.glb` 和可编辑的 `Baku-Fronts.blend`。完整街区工程另含地面、道路参考和建筑轮廓。 |
| 浏览器 | `src/fronts.ts` 使用 13 组实例网格，按跟踪点 112 至 430 米范围筛选。跟踪点移动 6 米后才更新变换缓冲。全景展示屋面，省去街边小件。 |
| 护网 | `scripts/vegas_kit/fence.py` 直接复用原作者的分段与开口算法。巴库版按 24 个赛道分区确定 1,479 段围栏和 2,973 段网面，独立处理维修区和古城墙旁的钢护栏。 |
| 路面 | `scripts/surface_field.py` 从既有 22 辆车的回放遥测，按每米重采样。剔除首圈、安全车时段、低速样本及主路边界外的维修通道。4,916,858 个有效样本投影到两条轮迹，按圈首尾循环滤波。 |
| 光照与水面 | `src/wear.ts` 使用轮迹密度、制动权重、临街建筑遮光和走线分布四个通道，随比赛时间改变橡胶沉积强度。水面底色来自海岸线距离，叠加多尺度色差和随视距过滤的高光。 |
| 机位 | `src/director.ts` 在 4 号弯出口附近平滑减小航拍机位侧向偏移。保持镜头朝向连续，避免车手被南侧楼檐挡住。 |

## 复现

安装 Node.js 24、Python 3.11 或以上版本、系统 Chromium 和 Blender 4.3。原始数据、网页模型和 Blender 工程均随本包提供。直接运行网页只需要 Node.js。以下命令从工程根目录运行。

```sh
npm ci
python3 -m pip install -r scripts/requirements.txt
python3 scripts/baku_streets.py maps/Baku.osm.pbf
npm run models:city
blender -b -t 2 --factory-startup --python-exit-code 1 -P scripts/test_street_blend.py
npm run test:environment
npm run offline
npm run test:cameras
python3 scripts/check_streets.py after approach city turn15 castle azadliq old-town pit waterfront --dist --width 1280 --height 660
npm run test:compare
```

修改构件源文件时保留米制坐标和局部轴向。Blender 里修改模型后不会自动反向生成 Python 脚本。编辑 `baku_fronts.py` 后使用 `npm run models:street` 重建网页模型和位置表。使用 `npm run models:city` 一并更新 Blender 街区总装。赛道地标和基础赛车可通过 `npm run models` 单独重建。

V6 和 V7 的八组实机帧在 `public/compare` 中，拍摄时间见 `scripts/check_streets.py`。更新对比图时，把同尺寸的旧版帧放到 `captures/before/`，新版帧放到 `captures/after/`，执行 `python3 scripts/compare_streets.py` 后重新构建。前期的赛车与街区对照保留了原有网址。

## 数据范围与授权

- 纯环境更新。保持原站的 `race.json`、`telemetry.bin` 和 `track.json`，车队模型、声音和比赛事件沿用 V6。
- 地图数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。数据源为 [BBBike 巴库提取包](https://download.bbbike.org/osm/bbbike/Baku/Baku.osm.pbf)，快照时间为 2026 年 12 月 19 日。提取时间晚于比赛，建筑与绿化可能已有变化。轮廓 ID 大于或等于 100000000000 时减去该偏移即为 OSM 关系编号。其余为 OSM 路径编号。
- 全部 1,463 个轮廓中，27 个有标注高度，688 个按楼层推算，748 个按街区和面积估算。地图与赛道中心线拟合的中位偏差约 1.7 米。石材、铁艺阳台、木封窗、坡屋顶、商铺及广告外观经过程序化重建。51 处围网开口和工作人员位置为布景估算。相机只对选定片段进行遮挡回归检查。
- 轮迹只反映拟合走线与制动密度。旧城区标线、路肩轮廓、海面颜色与光照来自视觉重建，未逐帧还原当日每处痕迹和海况。着色不参与车辆运动计算。
- 项目所有者已确认取得 Osada（@osadavc）许可。本地构建会获取授权脚本和资产，公开发布或再授权的范围需另行核对。更多来源与适用许可见 [素材说明](SOURCES.md)、[街区来源](STREETS.md) 和 [NOTICE](../public/NOTICE.txt)。
