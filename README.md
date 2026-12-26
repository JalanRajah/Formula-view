# Formula View · 巴库 2026

非官方 F1 阿塞拜疆大奖赛正赛 3D 回放。以 2026 年 9 月 26 日的 22 位车手和 51 圈实测计时为基础，可以自由选车、换机位、拖动时间轴和查看赛后分类。网页为非商业车迷项目，默认不依赖外部 API。

[下载单文件回放](media/Baku-26.html) · [短片](media/Baku-26-preview.mp4) · [航拍](media/Boulevard.jpg) · [换胎](media/Service.jpg) · [驾驶舱](media/Cockpit.jpg) · [车载](media/Onboard.jpg) · [旧城](media/OldCity.jpg) · [冲线](media/Finish.jpg) · [成绩](media/Final.jpg)

![首圈环绕视角](media/Racing.jpg)

## 正赛数据和新界面

封面可直接进入比赛数据。按 **D** 打开排名和差距，按 **J** 查看关键时刻、位置变化、维修区、赛会记录及无线电索引。右侧七个标签共用回放时间轴，曲线和表格均可定位到比赛画面。车手之间可用 VS 交换。窄屏布局支持触控，横向数据表可滑动查看。

用 `?driver=3&vs=12&t=5280&camera=tcam&panel=compare` 直接进入维斯塔潘和安东内利的第 46 圈。圈时 1:45.271 对 1:45.551，单圈差 0.280 秒，圈末相差 10.676 秒。详细来源、时间轴口径、缺失分段和回归命令见 [计时说明](docs/TIMING.md#比赛数据面板)。

`npm run data` 自动执行轨迹与分析面板两个步骤。生成单文件后运行 `npm run test:panel` 检查各页、曲线跳转、两次安全车和罚时。前端采用独立实现的转播布局，Saira 字体按 [SIL OFL 1.1](src/fonts/LICENSE-saira.txt) 分发。

## 巴库场景修订

更新了发车直道、主看台、维修楼、滨海公园和城堡段，加入石材与沥青法线、按比赛时刻变化的阳光、车辆投影和新机位。建议从 `?t=59.98&driver=63&camera=tv` 查看城门，用 `?t=60.66&driver=63&camera=nose` 查看爬坡。

本仓库的单文件网页使用独立底盘。已获许可的上游赛车与渲染适配器单独交付，公开分支只保留其接口。上方截图和 23.9 秒短片保留首版存档。

## 观看

在 GitHub 打开 `media/Baku-26.html` 后使用 **Download raw file** 下载，在近期 Chrome 或 Edge 中打开。浏览器需要 WebGL 2 和 DecompressionStream。受管浏览器若限制 file 协议，可以在仓库根目录运行 `python3 -m http.server 3000 --bind 127.0.0.1 --directory media`，访问 [本机离线版](http://127.0.0.1:3000/Baku-26.html)。服务器只需提供这一份 HTML。封面点「观看正赛」从起步开始，点「最后一圈」切到 Verstappen 的车载镜头。

| 操作 | 作用 |
| --- | --- |
| 点击排名或车顶标签、↑ ↓ | 跟拍车手。选择已退赛车手会跳至退赛前 14 秒 |
| 空格、时间轴、← →、Shift + ← → | 播放、定位、跳 5 秒、跳一圈 |
| 1 到 0、C | 驾驶舱、头盔、车载、车鼻、后视、尾随、转播、航拍、环绕、全景，或循环切换 |
| 拖动画面、滚轮 | 车内转头或绕车旋转，调整外部机位距离 |
| J、逗号、句号、− / + | 事件、上一事件、下一事件、0.25 至 64 倍速 |
| D、G、N、O | 逐圈与对比数据、地图、车手标签、桌面画中画 |
| M、F、H、? | 声音、全屏、隐藏界面、帮助与来源 |

计时塔底部可切换头车差距与前车间隔、前十与完整车阵。黄色时间条代表安全车。最终分类在最后一辆完赛车过线后生效。单文件地址或开发服务器地址也接受 `?t=5881&driver=3&camera=tcam` 参数，暂停在指定秒数、车号和镜头。支持 `quality=low` 和 `quality=high`，默认自动调节。

## 运行和部署

建议 Node.js 22.12 以上，开发环境使用 Node 24。仓库已包括处理后的数据和 GLB，无需先运行 Blender。

```sh
npm ci
npm run dev
```

开发服务器固定使用 3000 端口。停止开发服务器后，可用以下命令预览生产版。

```sh
npm run build
npm run preview
```

`npm run offline` 生成 `media/Baku-26.html`。网页、模型、压缩遥测、字体和许可均内嵌。生产静态目录为 `dist/`。Vercel 使用仓库根目录、Vite、构建命令 `npm run build`、输出目录 `dist`。已在 [vercel.json](vercel.json) 禁用 Git 自动部署，未创建部署。后续如需上线，先确认数据的非商业条件和资产权利，再由项目所有者选择部署与访问范围。

## 重建数据与模型

Python 3.12，Blender 4.3.2，系统需有 curl。初次采集会从 OpenF1、F1 和 FIA 下载原始输入至 `.cache/`。可设置 `F1_CACHE` 指向已有缓存。重建命令覆盖本版生成物，不覆盖原型。

```sh
python3 -m venv .venv
. .venv/bin/activate
python3 -m pip install -r scripts/requirements.txt
npm run data
npm run models
npm test
npm run offline
npm run test:browser
python3 scripts/adapters.py
python3 scripts/cameras.py
python3 scripts/browser.py --full
python3 scripts/preview.py --stills --video
```

浏览器测试优先使用系统 Chromium，缺失时可运行 `python3 -m playwright install chromium`。视频导出需要 FFmpeg 和 libx264。截图和 23.9 秒短片来自浏览器逐帧定位的真实回放。短片使用与播放器相同的 Web Audio 引擎和摄像机位置离线合成立体声。成片帧率不能当作实时帧率。生产构建的浏览器测试也可使用 `python3 scripts/browser.py --url http://localhost:3000/`。

- [数据格式和插值](docs/TIMING.md) 说明双表校验、时间原点、定位修正、进站、退赛与罚时。
- [授权、出处与替换接口](docs/SOURCES.md) 说明参考项目和新模型的边界。赛车是独立制作的共用底盘和 11 套车队配色，公开仓库未再分发上游赛车资产。模型、贴图、引擎录音和环境声都有可选的本地替换接口。
- [验收记录](docs/VALIDATION.md) 给出浏览器测试、同机位对比、已知偏差和未验证项。
- [运行时许可](public/NOTICE.txt) 包含前端依赖声明。OpenF1 衍生数据按 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 共享。

## 原型归档

保留用户在 `fccd2bb` 提交的 [制作说明](race/README.md)、[原型网页](output/race/Baku-2026.html)、[原型 Blender 5.3 工程](output/race/Baku-2026.blend) 和 [原型短片](output/race/Baku-Preview.mp4)。新版本使用根目录下的 `src/`、`scripts/`、`public/` 和 `media/`。新赛车模型可从 [formula.glb](public/models/formula.glb) 导入 Blender，地标见 [boulevard.glb](public/models/boulevard.glb)。新网页使用运行时生成的涂装、街景和机位，单独打开 GLB 不会显示这些效果。
