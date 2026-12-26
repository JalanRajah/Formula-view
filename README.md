# Formula View · Baku 2026

用 Three.js 回看 2026 年阿塞拜疆大奖赛正赛。选择 22 位车手中的任意一位，在 51 圈、两次安全车和维修区通行记录之间跳转。成绩以赛后分类为准。比赛定位经重采样、拟合和插值，方向盘转角、横向走线和个别车辆间距是估算值。

![V6 计时塔和回放控制栏](docs/V6.jpg)

## 参考与致谢

本项目在赛车建模、转播机位和回放交互设计上参考了 **Osada（@osadavc）** 的 F1 赛事回放作品，特此致谢。

## V6 界面

- 左侧英文计时塔包含 22 行和 11 支车队标志。点击车手跟拍，用左下角的按钮在 To leader、Interval 与 Tyre age 之间切换。
- 底部四组透明玻璃控件支持键盘焦点。空格控制播放，拖拽时间轴或点击事件标记跳转。点击比赛数据查看逐圈、胎况、进站和最终成绩。
- 按 7 使用电视转播，U 切换无人机，L 切换长镜头，8 切换航拍，0 打开赛道全景。独立机位可持续跟拍。O 开关画中画。

## 运行

建议使用 Node.js 24 和支持 WebGL 2 的桌面浏览器。数据与模型已包含在工程中，首次运行无需重抓数据或安装 Blender。

```sh
npm ci
npm run dev
```

在浏览器打开 [本地回放](http://localhost:3000/) 或 [第 13 圈车载](http://localhost:3000/?driver=3&t=1365.75&camera=tcam&pip=0)。点击播放后可启用声音。

| 命令 | 用途 |
| --- | --- |
| `npm run build` | 执行 TypeScript 检查，生成静态目录 `dist/` |
| `npm run preview` | 在本地检查静态构建 |
| `npm run offline` | 生成可直接打开的单文件回放 `media/Baku-26.html` |
| `npm run models` | 用 Blender 4.3 重建基础赛车和地标。地标模块位于 `scripts/mesh/` |
| `npm run data` | 通过网络或 F1_CACHE 缓存重新生成计时、走线和分析数据，覆盖已有数据 |

静态服务器应从站点根目录提供 `dist/` 的全部文件，使用 HTTPS 或 localhost 以便加载音频工作线程。Vercel 配置使用 Vite，已关闭来自 Git 的自动部署。离线网页、缓存和验收截图目录由本地构建生成。

## 工程与数据

- [验收命令与实测范围](docs/VALIDATION.md) · [比赛计时](docs/TIMING.md) · [走线与全景](docs/DRIVING.md)
- [导播与机位](docs/DIRECTOR.md) · [街区与 Blender](docs/STREETS.md) · [声音](docs/SOUND.md)
- [来源、许可及模型接口](docs/SOURCES.md) · [第三方声明](public/NOTICE.txt)

公开版使用独立建模的底盘、11 套车队配色、程序化赛道设备与合成引擎声。保留授权资源接入接口。上游高精度赛车、涂装贴图和录音包的公开再分发范围尚未确认。

本工程为非商业车迷作品。OpenF1 场次 11377 的衍生比赛数据按 CC BY-NC-SA 4.0 共享，独立街区数据库归功于 OpenStreetMap 贡献者并遵循 ODbL 1.0。车队标志用于识别参赛车队。底栏采用 [Liquid Glass Button Group](https://liquidglass.onemorethink.dev/r/button-group.json)，保留 [MIT 声明](src/components/liquid-glass/LICENSE) 及相关依赖许可。
