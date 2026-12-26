# Formula View · Baku 2026

用 Three.js 回看 2026 年阿塞拜疆大奖赛正赛。选择 22 位车手中的任意一位，在 51 圈、两次安全车和维修区通行记录之间跳转。成绩以赛后分类为准。比赛定位经重采样、拟合和插值，方向盘转角、横向走线和个别车辆间距是估算值。

运行 `npm run dev` 后打开 [本地回放](http://localhost:3000/) · [同机位对比](http://localhost:3000/compare.html#approach) · [城堡段跟拍](http://localhost:3000/?driver=3&t=1363.91&camera=chase&pip=0)

## V12 转播无线电

打开[拉塞尔驾驶舱 44:04.930](http://localhost:3000/?driver=63&camera=cockpit&t=2644.93)，按空格或点底栏播放键。约 1.9 秒后，画面右侧会随第一句通话出现车手姓名、队徽、声波和字幕。语音停顿或比赛暂停时收起。也可[直接从首句听](http://localhost:3000/?driver=63&camera=cockpit&t=2646.79)。底栏无线电图标可跳至当前或下一段，按 R 打开全场记录和语言设置。

- 正赛默认按比赛时间自动触发。看[转播](http://localhost:3000/?driver=63&t=2963.2&camera=tv&pip=0)会听到跨车手的转播精选，看[车手视角](http://localhost:3000/?driver=3&t=2929.3&camera=tcam&pip=0)只自动收听跟拍车手的公开录音。
- 按 `R` 或点「比赛数据 → 时刻 → TR 无线电」打开记录。在“比赛时间”输入 `44:05`、`00:44:04.930` 或发车后秒数，回车跳到当前频道最接近的通话起点。按 `[` 和 `]` 切换上一段、下一段。点击时间轴的车队色短线也能同步播放。
- 正赛条目、播放三角和“画面播放”都联动比赛。点“单听”、拖动音频波形或选听译句子暂停比赛，独立播放录音。赛前赛后仅供单听。

主动点播或在通话中继续播放时，回放等原声就绪，并按音频进度推进这一小段。若加载失败，继续播放画面与字幕，可以点无线电卡片重试。

目前可查到 23 段正赛录音及赛前、赛后各 4 段，未覆盖所有车手的全部通信。14 段转播精选依据同期文字直播重建，按 OpenF1 的公开时间对齐，实际播出片段和时刻可能有出入。原声需要联网，听译可离线阅读。[来源、按时间定位及验证](docs/RADIO.md)

![拉塞尔第 25 圈通话与画面](docs/V12-cockpit.jpg)
![转播中显示其他车手的通话](docs/V12-TV.jpg)

![通话间隙的回放界面](docs/V12-idle.jpg)

## 巴库街景与赛道

- 按巴库城市建筑轮廓放置 1,463 个建筑体，加入石拱券、柱式、金属阳台、木封窗和坡屋顶。11,253 个构件在浏览器中按距离筛选和批量绘制。
- 城堡段增加矮石墙、波形护栏、入口处的断续标线和路边商铺。制动区增加路肩、距离牌，直道细化护网、排水口和广告墙。全景中里海浅水带沿岸线变化。
- 根据 22 辆赛车的拟合走线和制动遥测估算橡胶沉积。未修改比赛结果、计时和赛车运动数据。建筑高度、装饰、赛道设施和磨痕均存在估算，详见[环境制作记录](docs/ENVIRONMENT.md)。

## 参考与致谢

本项目在赛车建模、转播机位和回放交互设计上参考了 **Osada（@osadavc）** 的 F1 赛事回放作品。根据项目所有者确认的许可，巴库街区复用了作者的 Python 建模函数和护网分段逻辑，特此致谢。

## 回放操作

- TR 默认「随镜头」。R 打开记录，可以单听、看听译稿和查看直播记录出处。切换机位不会改变比赛进度。可在 TR 面板关闭自动播放，在设置中单独调节音量。

- 左侧英文计时塔包含 22 行和 11 支车队标志。点击车手跟拍，用左下角的按钮在 To leader、Interval 与 Tyre age 之间切换。
- 底部四组透明玻璃控件支持键盘焦点。空格控制播放，拖拽时间轴或点击事件标记跳转。点击比赛数据查看逐圈、胎况、进站和最终成绩。
- 按 7 使用电视转播，U 切换无人机，L 切换长镜头，8 切换航拍，0 打开赛道全景。独立机位可持续跟拍。O 开关画中画。

## 运行

建议使用 Node.js 24、Git 和支持 WebGL 2 的桌面浏览器。巴库正赛数据、街区与地标已预先生成，播放无需安装 Blender 或重新采集数据。

```sh
npm ci
npm run dev
```

首次执行 `npm run dev` 或 `npm run build` 时，脚本通过 Git 联网获取固定版本的车队模型、涂装、引擎素材和建模依赖，并按 [校验清单](scripts/assets.lock.json) 逐项核对 SHA-256。后续构建复用本地文件。已有对应版本的完整上游工作区时，可以设置 `BAKU_ASSET_SOURCE` 指向该目录。无线电原声在播放时另行联网加载。

在浏览器打开 [本地回放](http://localhost:3000/) 或 [第 13 圈车载](http://localhost:3000/?driver=3&t=1365.75&camera=tcam&pip=0)。点击播放后可启用声音。

| 命令 | 用途 |
| --- | --- |
| `npm run assets` | 单独获取并校验车队、声音与建模依赖 |
| `npm run build` | 执行 TypeScript 检查，生成静态目录 `dist/` |
| `npm run preview` | 在本地检查静态构建 |
| `npm run offline` | 生成可直接打开的单文件回放 `media/Baku-26.html` |
| `npm run models` | 用 Blender 4.3 重建基础赛车和地标。地标模块位于 `scripts/mesh/` |
| `npm run models:street` | 从已有地理数据重建街景构件、护网布局和路面属性 |
| `npm run models:city` | 重建上述资源，另导出含立面和街区的 Blender 工程 |
| `npm run test:environment` | 检查场景尺寸、赛道净空、护网和路面 |
| `npm run test:compare` | 检查同机位对比页的切换、键盘和跳转 |
| `npm run data:radio` | 从 OpenF1 和 F1 官方音源重建通话索引与音量轮廓 |
| `npm run test:radio` | 检查无线电时钟、字幕、按需播放与断网降级 |
| `npm run data` | 通过网络或 F1_CACHE 缓存重新生成计时、走线和分析数据，覆盖已有数据 |

静态服务器应从站点根目录提供 `dist/` 的全部文件，使用 HTTPS 或 localhost 以便加载音频工作线程。Vercel 配置使用 Vite，已关闭来自 Git 的自动部署。离线网页、缓存和验收截图目录由本地构建生成。

## 工程与数据

- [验收命令与实测范围](docs/VALIDATION.md) · [比赛计时](docs/TIMING.md) · [走线与全景](docs/DRIVING.md)
- [导播与机位](docs/DIRECTOR.md) · [街区与 Blender](docs/STREETS.md) · [声音](docs/SOUND.md)
- [来源、许可及模型接口](docs/SOURCES.md) · [第三方声明](public/NOTICE.txt)

项目所有者已确认取得 Osada 的使用许可。上游原始素材作为构建依赖单独获取，许可范围见 [NOTICE](public/NOTICE.txt)。本仓库不授予第三方素材的再分发权。打包后的网页会包含本地素材，公开托管前请确认相关权利。

本工程为非商业车迷作品。OpenF1 场次 11377 的衍生比赛数据按 CC BY-NC-SA 4.0 共享，独立街区数据库归功于 OpenStreetMap 贡献者并遵循 ODbL 1.0。车队标志用于识别参赛车队。底栏采用 [Liquid Glass Button Group](https://liquidglass.onemorethink.dev/r/button-group.json)，保留 [MIT 声明](src/components/liquid-glass/LICENSE) 及相关依赖许可。

## 可编辑工程

立面原型和实例保存在 `media/Baku-Fronts.blend`。街区总装与赛道设备分别保存在 `media/Baku-Streets.blend` 和 `media/Baku-service.blend`。若需从车队资源生成可编辑的模型集合，先运行 `npm ci` 和 `npm run assets`，再使用 `blender -b --factory-startup --python-exit-code 1 -P scripts/editor.py`。安装时保留 `public/models/cars/`、`public/audio/` 和 `src/teamcars.ts`。
