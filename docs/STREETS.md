# 巴库街区与街道赛近景

在回放里选择 3 号车，按 6 跟拍，按 3 切换车载，按 0 看全景。下列时间都在维斯塔潘第 13 圈，使用比赛开始后的秒数。

| 画面 | 时间（秒） | 关注点 |
|---|---:|---|
| [2 号弯后直道](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1326.33&camera=chase&pip=0) | 1326.33 | 沥青、车道分缝、钢缆、商铺 |
| [服务区](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1330.024&camera=chase&pip=0) | 1330.024 | 路侧设备和树阵 |
| [城堡爬坡](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1365.75&camera=tcam&pip=0) | 1365.75 | 石墙前折线和窄路护栏 |
| [旧城看台](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1375.45&camera=chase&pip=0) | 1375.45 | 看台桁架、观众、沿街阳台 |
| [海滨大道](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1407.09&camera=chase&pip=0) | 1407.09 | 公园、指示牌和折角围栏 |
| [全景](https://jalanrajah.github.io/Formula-2026Baku/?driver=3&t=1326.33&camera=map&pip=0) | 1326.33 | 弧形海岸线、公园和路网 |

详见 [V7 脚本与环境](ENVIRONMENT.md)。

## 参考工程的做法

核对了 osadavc 的 [Vegas Replay 7da92b4](https://github.com/osadavc/vegas-gp-2026-replay/tree/7da92b44b1f327f29b22460ae425ff1f592a145b)。仓库顶层没有 README 或统一许可证，建模说明分散在脚本、接口文档和画面校对记录里。下列引用均按该版本核对。

| 来源 | 用途及巴库版处理 |
| --- | --- |
| [地理测绘](https://github.com/osadavc/vegas-gp-2026-replay/tree/7da92b44b1f327f29b22460ae425ff1f592a145b/data/scripts/geo/strip) | 上游按视频时刻映射里程，从车载画面追踪围墙并与航拍对齐。巴库沿用已标定赛道和比赛轨迹，映射当地 OSM 道路。缺少连续、带标定的本站墙面测量。 |
| [通用街区](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/blender/env/city/fabric.py) 和 [道路近景](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/blender/env/city/street.py) | 上游区分普通建筑、航拍树冠、路口、人行道和独立地标。巴库采用本地轮廓与程序化立面，保留政府大楼、希尔顿、火焰塔、城堡和维修区独立模型。 |
| [围网](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/blender/env/circuit/fence.py) | 参考分段立柱、上折网、横向钢索和紧固件。本站大致每 4 米一根柱。菱形网格尺度借鉴拉斯维加斯的 83 × 143 毫米参数。旧城沿用矮石墙与金属护板。各段没有逐件实测。 |
| [路面属性](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/src/engine/env/road.ts) 和 [着色器](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/src/engine/render/shading.ts) | 本站按全场轨迹每约 10 米汇总横向偏移和刹车频率，过滤首圈、安全车时段、低速与主路范围外样本。基于这些量绘制静态积胶和刹车纹理。接缝、修补、局部磨损和旧标线为视觉估计。 |
| [设备](https://github.com/osadavc/vegas-gp-2026-replay/tree/7da92b44b1f327f29b22460ae425ff1f592a145b/blender/env/paddock) 与 [观众](https://github.com/osadavc/vegas-gp-2026-replay/tree/7da92b44b1f327f29b22460ae425ff1f592a145b/blender/env/crowd) | 直接使用 obj.py、props.py、vehicles.py 和 crowd_people.bin。Blender 烘焙 16 种无本站专属贴花的设备原型，按距离实例化。由网格和骨骼姿态离线生成六排观众图集，供主看台和沿线看台使用。观众为静态分层图像，维修楼阳台另用轻量贴图。 |
| [画面对照](https://github.com/osadavc/vegas-gp-2026-replay/blob/7da92b44b1f327f29b22460ae425ff1f592a145b/docs/QUALITY_PASS.md) | 参考其按固定画面对照的做法。检查时固定相同机位与比赛时刻。官方实拍依据和局限另见 [DRIVING.md](DRIVING.md) 及 [SOURCES.md](SOURCES.md)。 |

上游项目的整体许可由项目所有者确认。上游原始文件由 `npm run assets` 在本地获取，并按固定版本校验。没有把拉斯维加斯的整座城市移到巴库。

## 地理数据与估算

地图及建筑数据 © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)。[BBBike 巴库提取包](https://download.bbbike.org/osm/bbbike/Baku/Baku.osm.pbf) 的 SHA-256 为 `fde5fdbfdb77f36f20a11df66e5194e4fe5215fa16a2fb2c577d2859ff34a8d1`。本次源码包附有相同快照 `maps/Baku.osm.pbf`。脚本使用 OSM 关系 [11266687](https://www.openstreetmap.org/relation/11266687)，排除维修路线后做局部仿射拟合。OSM 参考线采样到回放赛道中心线的距离中位数约 1.7 米，第 90 百分位约 4.0 米。它衡量两种中心线的差距，不能用作建筑或车手的定位精度。

- 生成 1,463 个建筑轮廓，其中 27 个带高度、688 个按标注楼层推算、748 个按片区和占地估算。建筑轮廓经过裁剪、简化和屋顶三角化，政府大楼、城墙和看台等保留建模空间。玻璃、拱窗、店面和石材由程序绘制，近处增加檐口和栏杆。数据未逐栋核实到比赛当天。
- 水岸、绿地和路网使用 4096 × 3000 的地面图。树冠混合地图点位与公园边界内的程序化布置。地形从赛道高程平滑延拓。设备摆放、广告、道路标线及看台规模为场景重建。太阳随计时变化，街区底图的接触阴影固定。
- 由 `public/data/streets.json` 与 `public/data/fronts.json` 组成独立的街区衍生数据库，以 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供。此数据库与 OpenF1 数据分开。地图署名见欢迎页、全景和操作说明。计时和遥测没有因建模发生变化。

## 生成与检查

以下命令从项目根目录运行。已构建的素材随包提供，重新生成时才需要 Python 依赖、Blender 4.3 和 Chromium。脚本使用系统 PATH 下的 chromium。

```sh
npm ci
python3 -m pip install -r scripts/requirements.txt
python3 scripts/baku_streets.py
blender -b -t 2 --factory-startup --python-exit-code 1 -P scripts/service.py
python3 scripts/grandstand.py
npm run models:city
npm run offline
npm run test:environment
npm test
npm run test:lines
python3 scripts/cameras.py
python3 scripts/check_streets.py streets-after --dist
```

`baku_streets.py` 也接受本地 PBF 路径。Baku-Streets.blend 中包含按 OSM 编号命名的建筑、地面、赛道定位参考、11,253 个链接实例和默认隐藏的 16 件设备原型。城市坐标以米为单位，X 向东，Y 向北，Z 向上。路缘、围栏、广告、车库、观众、地标和赛车由网页引擎单独组合。编辑 Blender 文件不会自动反向写入网页。

截图脚本按输出目录生成画面，参数 --hud 显示计时塔。摄像机检查使用拉塞尔和维斯塔潘的起跑、进站、维修区通行、正常比赛和收官片段，对转播、航拍、长镜头、无人机每 0.125 秒采样，尾随和环绕每 0.5 秒采样，另抽查首圈所有车手通过 4 号弯后楼檐的情况，无法涵盖每一帧、所有车手和手动旋转角度。软件 WebGL 截图验收不能用于推断独显帧率。
