# 数据、授权与建模依据

## 数据使用范围

本项目用于非商业车迷交流。衍生比赛数据包（不含独立的 `streets.json`） 和单文件网页内的对应数据按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 共享。署名 OpenF1，见其[首页许可](https://openf1.org/)与[接口文档](https://openf1.org/docs/)。已做时间对齐、插值、轨迹拟合、横向分离、格式转换和压缩。赛事和车队名称用于说明事实，商标权归各权利人。本项目未获 F1、FIA、车队或赛事方背书。

| 依据 | 用途 |
| --- | --- |
| [OpenF1 Session 11377](https://api.openf1.org/v1/sessions?session_key=11377) | meeting 1295，circuit 144，2026-09-26 巴库正赛 |
| [OpenF1 Team Radio](https://api.openf1.org/v1/team_radio?session_key=11377) | 31 条时间索引和官方原声地址，播放时外部读取。听译与近似处理见 [RADIO.md](RADIO.md) |
| [F1 官方成绩](https://www.formula1.com/en/results/2026/races/1295/azerbaijan/race-result) | 最终分类、积分、博托莱托赛后加罚 |
| [FIA Race History Chart](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racehistorychart_v01.pdf) | 自每位车手的单圈计时累加过线时间 |
| [FIA Race Lap Chart](https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_racelapchart_v01.pdf) | 独立核对发车顺序及 51 圈过线名次 |
| [FIA 媒体资料](https://www.fia.com/sites/default/files/media_kit_-_azgp_2026_0.pdf) | 赛道背景、车型尺寸及比赛周末资料 |
| [F1 分站页](https://www.formula1.com/en/racing/2026/azerbaijan) · [发车车载页面](https://www.formula1.com/en/video/2026-azerbaijan-grand-prix-best-race-start-onboards.1877419698525928548) · [车载集锦页面](https://www.formula1.com/en/video/top-10-onboard-moments-2026-azerbaijan-grand-prix.1877582252862932996) | 场景及机位参考索引，未复制录像或原声 |
| [赛道及照片](https://en.wikipedia.org/wiki/Baku_City_Circuit) · [政府大楼](https://en.wikipedia.org/wiki/Government_House,_Baku) · [火焰塔](https://en.wikipedia.org/wiki/Flame_Towers) | 比较弯道序列、街区轮廓、拱廊和玻璃幕墙 |
| [赛道官网](https://www.bakucitycircuit.com/) · [MultiViewer 赛道标注](https://api.multiviewer.app/api/v1/circuits/144/2026) · [OpenStreetMap](https://www.openstreetmap.org/#map=16/40.373/49.845) · [卫星图参考](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/15/12360/20921) | 复查地标、弯号与海岸大致方位，未分发底图。Mapillary 街景入口只返回前端页面，没有取得可验证的连续街景 |

官方 PDF、网页、照片和视频不随仓库分发。计时表只用于核对比赛事实。Blender 建模的建筑外观和比例均为近似，未做摄影测量。

## 原型和上游

旧原型见提交 [fccd2bb](https://github.com/JalanRajah/Formula-view/commit/fccd2bbdf6ade844fce841eca7dfd920330307c9)。重建地标所需的 primitives.py 和 landmarks.py 已迁入 `scripts/mesh/`，运行和构建均不再依赖旧原型目录。

参考 [Vegas Replay 源码](https://github.com/osadavc/vegas-gp-2026-replay/tree/7da92b44b1f327f29b22460ae425ff1f592a145b) 和[线上效果](https://vegas-gp-2026-replay.vercel.app/)。检查时仓库根目录无 LICENSE，GitHub 的 license 字段为空。字体目录的 Saira 许可不覆盖项目。下表记录 V12 的实现。素材归属另见项目自带的 [声明](../public/NOTICE.txt)。

| 模块 | 参考实现观察 | 本版处理 |
| --- | --- | --- |
| 数据 | Python 离线构建轨迹与事件，JSON 描述二进制通道 | 重新采集指定场次，FIA 双表校正，独立 5 Hz 采样器 |
| 建模 | `blender/lib/f1base`、各队构建脚本、车身分区绘制、不同精度 GLB | 按固定版本获取车队、头盔、轮胎和涂装资源，使用巴库独立场景与仪表适配。附带通用赛车作为加载失败时的后备 |
| 画面 | React、Three.js、状态管理、夜景材质、探针、后期、分档渲染 | Vite、TypeScript、Three.js，日间天空、环境反射、局部阴影、分区裁剪和动态分辨率 |
| 交互 | 机位导演、计时塔、事件条、遥测卡片、画中画、数据抽屉 | 保留相近的布局和快捷键，结合英文计时塔、中文数据抽屉和 React 玻璃控件 |
| 声音 | 上游 SOUND 文档列有比赛车载、练习起步与赛道录音，另有维修区 WAV 和音频工作线程 | 使用上游引擎频谱、巴库遥测与 Web Audio 合成动态声音。无线电按需请求官方音源，不随仓库分发录音 |

项目所有者已确认取得作者许可。`npm run assets` 根据 [清单](../scripts/assets.lock.json) 获取固定版本的 106 个原始文件，并用另外 4 个已校验的源文件生成 `src/merge.ts`、`scripts/vegas_kit/fronts.py` 和 `scripts/vegas_kit/fence.py`。脚本只读取所需文件，不运行上游安装脚本。以上 109 个本地依赖均不进入 Git 版本库。需重建 Python 或 Blender 资源时请先执行此命令。仓库已保存巴库阵容清单。若需核对 11 支车队的映射，可运行 `python3 scripts/import_fleet.py /path/to/upstream --check`。

`src/fleet.ts` 加载 `src/teamcars.ts` 导出的 `fleet(drivers, refresh)`，按发车顺序返回符合 TeamCar 接口的实例。加载出错时回退到通用底盘及下文的替换接口。单文件构建会内嵌本机车队资源，请勿将带私有资源的 HTML 提交到公开仓库。

### 巴库场景修订

- 旧城的 8 号弯参考 [2026 年排位赛照片](https://cdn-2.motorsport.com/images/amp/0kZXlA86/s1000/george-russell-mercedes.webp)、[爬坡沿街立面](https://images.motorsport-magazin.com/images/1200/900/0762594.jpg)和[城门反向视角](https://cdn-9.motorsport.com/images/amp/6xEkVvj0/s1000/pistin-genel-gorunumu.jpg)。城门、垛口、塔楼、白绿过街线、路牌、波形护栏和维修区均独立建模。临街楼依据风格和尺度重建，广告为程序绘制的近似示意，不保证各年份具体赞助位与赛事直播一致。
- 主看台五分区参考 [GP Destinations](https://gpdestinations.com/f1-tickets-azerbaijan-grand-prix-in-baku/)，部分遮棚参考 [GP Traveller](https://www.gptraveller.co.uk/trip_planner/choosing-a-grandstand-at-the-azerbaijan-grand-prix/)，维修楼玻璃与框架参考 [TK Project](https://tkproject.az/en/projects-en/1463/?lang=en)。看台与指挥台由 巴库赛道曲线分段布置。
- 路面和城墙的颜色与法线贴图来自 Poly Haven 的 [Clean Asphalt](https://polyhaven.com/a/clean_asphalt) 和 [White Sandstone Bricks](https://polyhaven.com/a/white_sandstone_bricks)，按 [CC0](https://polyhaven.com/license) 使用。这些为通用材质样本，非巴库原址扫描。照片仅供参考。
- 太阳方向按 2026-09-26 的纬度、经度和发车 UTC 时刻近似，随回放时刻变化。光强、色温、云层和雾为艺术调校。树木、公园摆设和观众采用确定性程序布置。

### 授权模型接口

`public/models/overrides.json` 默认为空。可按车号或 OpenF1 英文车队名指定已获许可的、贴图内嵌的 GLB，车号优先。例子中的路径均相对 `public/models/`，文件需要自行获权后提供。

```json
{
  "63": {
    "file": "licensed/team_lod0.glb",
    "rights": "授权证明文件的实际编号或路径",
    "maps": {
      "M_Livery": "licensed/driver63.webp",
      "M_Helmet": "licensed/helmet63.webp"
    }
  }
}
```

单位为米，+Y 向上、+Z 向前、+X 向左，原点位于轴距中点下方地面。保留 `steer_FL/FR`、`wheel_FL/FR/RL/RR`、`driver_helmet`、`tcam_housing`、`steering_wheel` 和 `rw_flap` 的局部枢轴。支持 Meshopt。此接口替换近景模型和指定材质，远景仍为自制模型。自定义仪表、镜面、不同翼片角度、复杂纹理及多层采样音频库仍须按具体资产适配。没有获权样本时无法验证原版资产的实际加载结果。

### 授权录音接口

`public/audio/overrides.json` 默认为空。可在 `public/audio/` 内放置已获再分发许可、首尾衔接的引擎定转速录音或看台环境声。示例如下。

```json
{
  "engine": { "file": "licensed/engine.wav", "baseRpm": 9000, "gain": 0.85, "rights": "录音权利人及授权编号" },
  "crowd": { "file": "licensed/stands.wav", "gain": 0.8, "rights": "录音权利人及授权编号" }
}
```

`engine` 和 `crowd` 可分别省略。引擎采样共用一个音源，按车辆独立变调、滤波和声像定位，转速基准须匹配实际录音。环境录音在主看台附近增强。首次播放后异步解码，失败时保留合成声。两类覆盖配置中的权利说明会随构建分发，请只填写适合公开的授权说明。单文件构建会将引用的文件一起打包。短片导出始终使用程序合成声。

`python3 scripts/adapters.py` 只在测试页面替换配置，使用本项目的赛车与临时生成的纯色贴图和脉冲测试信号验证加载和变调。不修改用户配置，也不包含任何上游文件。

### 第三方组件

Three.js 和 Meshoptimizer 解码器采用 MIT，Lucide 采用 ISC 并含 Feather 许可，Barlow、Barlow Condensed 和 Rajdhani 采用 OFL。完整运行依赖声明见 [NOTICE](../public/NOTICE.txt)，同时嵌入离线页面。
