# 三层别墅交接说明 · A 接续

2026-12-16　|　分支 `feat/a-villa-p1`　|　功能提交 `b8ee5b0`

## 从哪里接手

本版接续 B 的三层别墅 `dc89dd8`。这个基线已包含当时的 `dev`（`0e56ceb`）。希望继续加工时，请在本分支基础上新开自己的功能分支。若直接从旧 `dev` 开始，可能看不到三层别墅和本轮交互。已经在本地开发的同学请先保留自己的改动，再比对差异。

提交集成时由 D 确认目标分支，建议先向 `dev` 提交 PR。相对 B 的基线，本版没有修改 `src/types/houseState.ts`、`src/store/`、`src/charts/`、安全、智慧及绿色模块目录。人物、界面和脚本的协作改动列在下表，合并前请相关成员核对。

## 运行与复现

- Windows 试用包解压后双击 `good-house-3d/start-win.bat`，保留命令窗口，按窗口中的本机地址访问。程序优先使用 Python，也有 Windows PowerShell 备用启动方式。不要双击 dist 内的 HTML。
- 源码开发可用 Node.js 24 和 npm 11。本机测试版本为 Node.js 24.16.0、npm 11.13.0。第一次安装依赖需要可访问 npm 源。建议使用开启硬件加速的 Edge 或 Chrome，需 WebGL 2。

```powershell
npm.cmd ci
npm.cmd run dev
```

构建、测试和生成试用包可在仓库根目录执行以下命令。最后一条会重新构建，产物在 `dist/_portable/good-house-3d/`。

```powershell
npm.cmd run build
node --test src/core/tests/*.test.mjs src/modules/character/tests/*.test.mjs src/modules/green/tests/*.test.mjs
node scripts/package-dist.mjs
```

## A 的功能与复验路线

| 环节 | 操作 | 应看到的结果 |
| --- | --- | --- |
| 场景与选取 | 切换全景、客厅、厨房、主卧、屋顶光伏；悬停、单击、双击对象 | 名称、高亮、聚焦和属性卡一致。室内切换有淡入淡出 |
| 漫游 | 进入漫游后单击场景，WASD 行走，左键拖动转向，V 切换第三人称，Shift 跑，空格跳，Esc 退出 | 关门阻挡，开门可通行。楼梯从左侧上，平台横移转身继续，途中可停步 |
| 屋顶 | 23 时走出楼梯间，站到门外约 1 米，对准门洞按 E 关门，再按 E 开门 | 推拉门默认开启，门扇靠实墙收纳，闭门有碰撞，门口站人会阻止夹人。重置后恢复开启 |
| 日间舒适 | 9:30 在一楼卧室开合窗帘，随后回客厅切换时间、开窗、关窗和窗型 | 卧室直射光斑被遮挡，客厅南窗有气流，关窗时对比普通窗和节能隔音窗。只用客厅南窗展示共享窗型指标 |
| 夜景 | 关闭其他室内灯，单独切换客厅灯和色温。去二楼西侧看廊灯，再上屋顶 | 主灯和灯槽同步，二楼灯罩及底座避开隔墙。屋顶楼梯口、灯槽、休闲区及矮墙有暖光 |
| 复位与性能 | 一键重置，重复上述流程。出现卡顿时按 F8 保存漫游日志 | 核对门、窗帘、镜头、人物和选择状态。可用 `node scripts/roam-report.mjs <日志文件路径>` 汇总长帧 |

## 代码与协作边界

| 接手人 | 关注文件 | 合并时核对 |
| --- | --- | --- |
| A | `src/core/HouseViewer.ts`、`src/core/environment/`、`src/core/navigation/`、`src/modules/interaction/`、`src/modules/comfort/` | 光照、碰撞、选取与舒适。屋顶见 `RoofPavilion.ts`、`VillaDoors.ts` 和 `VillaCatalog.ts`。屋顶照明按时段与场景模式自动调整，采用局部光照计算，不增加阴影贴图 |
| B | `public/models/character/lin.glb`、[人物来源说明](../public/models/character/README.md)、`src/modules/character/` | 人物动作、灯位、采光和性能降级有协作修改。换模型时核对骨骼、动作名和鞋底高度。六段楼梯尺寸在 `VillaStairs.ts`，步态在 `StairPose.ts`。本版二楼已改成一间家庭浴室，避免更新 GLB 时恢复旧布局 |
| C | `src/ui/labels.ts`、`src/ui/panels/` 中的 Overview、Safety、Smart 三个面板，`scripts/`、`vite.config.ts` 和 `tsconfig.node.json` | 保留漫游提示、手动人物状态、日志和便携启动支持。局部设备状态见 `VillaDevices.ts`，未将每盏灯、用水及家电都接入全屋计量 |
| D | [分工与验收方案](分工与验收方案.md)、[PR 模板](../.github/pull_request_template.md) | 核对跨目录改动，合并后串测安全、舒适、绿色、智慧及全局重置，避免反复触发后灯光和报警状态残留 |

本版有针对别墅节点名、墙柱位置和踏步尺寸的运行时修整。替换模型前请对照 `FixtureMounts.ts`、`VillaLighting.ts`、`RoofPavilion.ts`、`VillaStairs.ts` 及门窗碰撞代理。避免在新模型里重复制作已有的推拉门和灯具。

## 已测结果和待验收项

本地构建及类型检查通过，148 项自动测试通过。浏览器测试使用 Edge、RTX 4060 Laptop 和流畅档，场景载入后采样。

| 实测 | 结果 |
| --- | --- |
| 23 时第三人称从一楼上屋顶，走出新门后原路返回 | 4,757 帧，平均 55.0 FPS，最慢半秒约 53.9 FPS，最长帧间隔 27.6 ms |
| 夜间 9 处入口往返与走、跑、跳共 39 段 | 3,393 帧，最长帧间隔 27.7 ms，两趟测试均未记录到超过 40 ms 的帧 |
| 屋顶推拉门 | 实机 E 键关门、闭门阻挡、再开通行通过。防夹和重置另有自动测试 |

这些记录只覆盖本地路线。合并后请用最终包在答辩机上检查独立启动、平均帧率不低于 25 FPS、全程稳定以及四主题各自的触发、反馈和复位。建议至少连续运行 5 分钟。公开分发前请核对第三方模型和动作的来源及使用范围。
