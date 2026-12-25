# Formula-view
有趣的围场

## 巴库 2026 · 阿塞拜疆大奖赛

这份非官方 3D 回放覆盖 51 圈正赛，可选择 22 位车手和 6 个机位。

下载 [独立回放文件](output/race/Baku-2026.html) 后用 Chrome 或 Edge 打开。选择「观看正赛」从发车开始，或选择「最后一圈」跟随维斯塔潘。点排名塔切换车手，按 `C` 切换机位，按 `J` 跳到关键时刻。

![巴库首弯实机截图](output/race/Baku-Turn1.png)

[20 秒预览](output/race/Baku-Preview.mp4) · [冲线截图](output/race/Baku-Finish.png) · [Blender 工程](output/race/Baku-2026.blend) · [源码、数据来源及完整重建步骤](race/README.md)

## 继续开发

网页播放器和 Blender 脚本位于 `race/src`。原始遥测下载缓存、依赖目录和临时构建文件不随仓库提交。修改交互界面时，可以从已提交的 HTML 提取赛道、模型和回放数据，省去重新下载遥测及运行 Blender 的步骤。

在仓库根目录执行以下命令。提取步骤只写入缺失的文件，重新打包会更新 `output/race/Baku-2026.html`。

```sh
npm ci --prefix race
node race/src/unpack.mjs
npm run build --prefix race
```
