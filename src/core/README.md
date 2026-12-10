# 成员 A · 第一阶段底座与人工验收

## 本轮交付边界

本轮只保存本地改动，**等待用户人工验收，不 commit、不 push、不创建或合并 PR**。公共状态类型仍是冻结 v1.0.0，没有为漫游、悬停或测试场新增业务状态字段。

已具备可独立验收的加载、光照阴影、WASD 静态碰撞、五预设及 Raycaster 交互能力。**这不等于全组 Gate 1 已通过**：成员 B 尚未在当前工作树提供正式住宅白模，成员 C 的正式 Store/HUD/图表不在本轮修改范围，仍需后续在真实房屋上校准并联调。

共享 [AI_CONTEXT.md](../../AI_CONTEXT.md) 仅存角色中立的公共规则，不再写“当前我是 A”、当前个人分支或功能开发日志。个人身份可放本机 `AI_CONTEXT.local.md`（已忽略，不自动读取，不覆盖公共规则），或在会话中声明。

## 1. 启动

在项目根目录执行：

```powershell
# 仅首次安装 / 锁文件变化后需要
npm ci

# 日常启动；保持终端运行，Ctrl+C 停止
npm run dev -- --host 127.0.0.1
```

打开终端显示的 HTTP 地址，加上 `?debug=core`，通常为：

- 主验收台：<http://127.0.0.1:5173/?debug=core>，默认加载导航技术白模。
- 原三块夹具：<http://127.0.0.1:5173/?debug=core&fixture=blocks>，用于拾取和旧问题回归。
- 不带 query 的默认页面不变，仍由成员 C 的 App 负责；不是这份独立技术验收台。

如 Vite 提示已有本项目服务，先使用它给出的地址，不重复启动或随意杀进程。端口变化时以终端为准。不要用 `file://` 直接打开构建产物。

## 2. 本轮功能与限制

| 项目 | 已实现 | 明确限制 |
| --- | --- | --- |
| 加载管线 | GLB 2.0、本地 Draco、OBJ、ASCII / 二进制 FBX；URL与本地文件；错误反馈、取消竞争、晚到释放 | GLB 只接收自包含资源；OBJ 须无 MTL 引用；FBX 支持无纹理或内嵌纹理，外部依赖明确拒绝；不宣称支持任意多文件资产包 |
| 光影 | 方向太阳光、半球光、PCF 阴影、ACES、模型范围覆盖、可调太阳方位 | 方位旋钮是阴影诊断，不是 24h 采光算法、lux 或真实太阳轨迹；天空与舒适模块属于下一阶段 |
| 相机 | Orbit旋转/缩放/平移；五预设球面过渡；选择聚焦、整模取景 | 房间语义需真实房屋校准；大物体超出取景距离/裁剪范围时明确提示，不悄悄裁切 |
| 漫游 | 1.7m高/.25m半径胶囊、1.6m眼高；WASD、拖动环顾、重力、双面静态碰撞、滑墙、越界恢复 | 无跳跃、自动跨台阶、第三人称人物或动态门控制；移动门或碰撞面后需重建静态快照 |
| 拾取 | 悬停绿色框、单击黄色选框、双击/按钮聚焦、空白取消、拖动不误选 | 不修改共享材质；测试场自身为一个大mesh，整场会作为一个对象，独立物体用三块夹具验收 |
| 生命周期 | 单一RAF、暂停/后台/零尺寸挂起、上下文恢复、替换/卸载/销毁清理 | 技术测试帧率不是完整房屋性能结论；正式业务仍须接唯一Pinia Store |

加载策略和资源细节见 [ModelLoader.formats.md](./assets/ModelLoader.formats.md)；漫游设计与测试边界见 [navigation/README.md](./navigation/README.md)。

### 导航白模来源

使用 Three.js r187 的真实资产 collision-world，以可逆白色材质显示，**没有用代码手拼一栋替代住宅**。资产仅放成员 A 的调试目录，不写成员 B 的 public 目录。

- 原始 GLB 94,556 bytes，1,754 三角形；许可和作者证据见 [资产说明](./debug/fixtures/README.md)。
- 模型保留原始坐标，包括低于 Y=0 的平台，未偷偷自动居中、缩放或修改文件。
- 场景为导航/碰撞测试场，不是正式两室一厅，也不要求各平台相互连通。
- 五预设在这份测试场显示为“全景、中央高台、西侧平台、东侧通道、俯视”。内部仍使用冻结的 `overview/living/kitchen/bedroom/roof` 五个ID，将来由 B 的真实房屋坐标替换。

## 3. 人工验收清单（约 15 分钟）

建议先 Ctrl+F5 刷新主验收台。桌面浏览器开启硬件加速；手机宽度只验布局，不要求触屏实现WASD。

### A. 启动与共享规则

1. 默认出现白色导航测试场，状态“运行中·轨道观察”，有“加载成功 #1”，无启动错误。
2. 共享上下文没有当前成员/个人分支声明；个人角色不再随该文件传给全组。
3. 公共状态类型保持 v1.0.0，未加入本轮技术状态。

### B. 基础光照与五视点

1. 左键拖动旋转、滚轮缩放。
2. 用**中键拖动或 Shift+左键拖动**平移。右键不绑定相机，画布拦截可取消菜单事件；浏览器/扩展先于网页处理的手势无法保证被网页禁用，因此不依赖右键。
3. 依次点击五个视点，再快速反复点击“西侧平台、东侧通道”。应绕目标平滑移动，不再先冲向中心放大；快速切换最终落在最后一项。
4. 在“模型加载与光影”中拖动太阳方位。白模亮暗和地面/墙体阴影应变化，不白屏，无大片自阴影条纹。此处不验第二阶段采光指标。
5. 白模勾选框可切回原材质，再切回白色，不应改变几何或使纹理资源持续增长。

### C. WASD 与真实地面

1. 选择“漫游出生区：中央高台”，点击“进入 WASD 漫游”。
2. 相机在平台上、眼高约1.6m，先点画布获取焦点。按W前进1–2秒、S后退、A/D横移；W+D不应比单方向明显更快。
3. 左键按住拖动环顾，不能翻转；松开鼠标不继续旋转。不需要右键或pointer-lock权限。
4. 点击地址输入框后输入W：只能输入文字，相机不能继续走。切标签/失焦/暂停后也不能留下“粘住的W”。
5. 在画布有焦点时按Esc退出，恢复进入漫游前的轨道视点。也可点退出按钮或五视点退出。
6. 跌出场景边界会回最后验证的出生点，不无限坠落。台阶和悬空平台不保证能直接走上去，不将其误称为已完成楼梯控制器。

### D. 防穿墙专项（无需自己找墙）

1. 在轨道模式选择“漫游出生区：**防穿墙专项（面向墙）**”。选择出生区不会自动开始走。
2. 点击进入漫游，持续按W **3–5秒**，再多按几秒。
3. 预期：先向前小幅移动，随后稳定停在墙前，不能穿过去，也不是跌落后重置。
4. 右侧“相机坐标（眼睛）”应稳定在约 **`16.78, 1.87, 0.00`**。墙面X约17.026，胶囊半径.25，故眼睛/胶囊中心X约16.776。
5. 可斜着贴墙移动，不应因顶墙不断向上爬。场景中的实际门洞不在此专项保证范围；1米门洞/低门楣/薄墙/角落另有确定性自动回归，不冒充已在正式住宅验收。

### E. 非法出生点与模式恢复

1. Esc退出，展开“自定义脚底导航点”。输入 X=-4、Y=100、Z=4，点“设置导航点”，再点进入漫游。
2. 应提示没有可靠地面/站立净空，保持轨道模式，不把相机放到空中。
3. 点击“加载导航白模”即可恢复已校准的默认出生点。
4. 漫游中暂停再恢复，松开按键后不能自行继续走；漫游中卸载/销毁应退出模式并清输入。

### F. Raycaster 悬停、选中与聚焦

1. 点击“三块 GLB 夹具”，以三个独立命名块检查交互。
2. 悬停物体出现**绿色框**，右侧显示 `Debug_Block_*`；移出后悬停框消失。
3. 单击出现**黄色选框**；悬停已选对象不应叠两层框。移动到另一物体应能区分悬停和选中。
4. 双击目标，或单击后点“聚焦选中”，相机应平滑取景该物体；点击空白取消选择。
5. 拖动很远后拖回起点松开，不得误选。Shift+左键平移不能误选。
6. 其他共享材质物体不应跟着变色；框选不修改原材质。点复位回全景并清选择。

### G. 三格式加载与坏文件

1. 下载界面提供的GLB、OBJ、FBX解析样例，分别从文件选择器导入。每种都应显示成功、文件名保留，计数增加；可点“适配模型”近距离观察。
2. 连续两次选择同一文件，不卸载：每次成功次数都要增加。同一个模型外观不变是正常的。
3. 导入一个空`.glb`：视口及加载区明确显示“0字节”错误，旧模型保留，成功次数不增加。
4. 任意文本伪装成`.obj/.fbx`，或OBJ含`mtllib`外部依赖：应明确拒绝，不显示空模型假成功。
5. 加载不存在的URL，或Vite回退HTML的地址：应报告HTTP/格式错误，不白屏。失败后直接导入有效文件即可恢复。
6. ASCII/二进制FBX以及真实内嵌PNG解码另有浏览器自动验收；任意外部贴图、多文件MTL包、KTX2/Meshopt不属于本轮支持范围。

### H. 生命周期与窄屏

1. 暂停时帧计数停止、FPS为“—”；恢复继续渲染。
2. 销毁后没有canvas，重建后始终只有一个canvas。连续重建5次，监听器和几何/纹理数量不能持续线性增长。
3. 将窗口缩窄到390px左右：没有横向溢出，画布和面板均可访问；默认不带query的App不受影响。
4. 禁用WebGL时显示可读错误，重建可重试，无未处理Promise异常。

## 4. 自动检查

在项目根目录执行：

```powershell
npm run build
node --test src/core/tests/*.test.mjs

# 先启动dev；真实Chrome测试（与unit命令分开）
node src/core/tests/browser-check.mjs

# 生产包：另一个终端运行预览，再测
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
node src/core/tests/browser-check.mjs --production

# 可选：无WebGL错误恢复
node src/core/tests/browser-check.mjs --no-webgl
```

浏览器脚本默认使用本机Chrome；其他机器可设置 `CHROME_BIN`，目标地址可设置 `BASE_URL`，调试端口可设置 `BROWSER_DEBUG_PORT`。无需额外安装测试框架。截图与JSON结果写入已忽略的 `.core-check.local`，临时Chrome使用独立临时profile，不接管个人浏览器。

单元回归包含：三格式校验/取消/释放、世界坐标非有限值拒绝、共享材质、hover/focus/裁剪边界、球面过渡、门洞/薄墙/低门楣/角落/贴墙/归一化速度、焦点/暂停/退出及重复销毁。坏纹理占位拒绝用例可能输出预期的FBXLoader警告，不是正常启动告警。

真实浏览器回归包含：授权白模、五视点、渲染光影变化、WASD/地面/实际模型顶墙、输入隔离、Esc、非法出生点、hover/聚焦、GLB/OBJ/ASCII与二进制FBX/内嵌PNG、坏文件保留旧模型、重复导入、重建、默认App和窄屏；开发模式另测Store预设确认及加载期间重新进入漫游的竞态。

Vite仍可能报告Three调试分块超过500kB，这是包体积警告，不隐藏、不当作构建失败，也不声称已经完成包体积优化。

## 5. 给成员 B/C 的正式接入

```typescript
import { HouseViewer } from '@/core/HouseViewer';

const viewer = new HouseViewer(container, {
  readState: () => store.$state, // C的唯一Pinia Store，不另建业务状态
  onSelect: (name) => { store.selectedObjectName = name; },
  onHover: (name) => { /* 临时悬停展示，不需要扩展公共HouseState */ },
  onMetrics: (metrics) => { store.fps = metrics.fps ?? 0; },
  onError: (message) => { /* 展示可恢复错误 */ },
  onNavigationMessage: (message) => { /* 导航提示 */ },
});

await viewer.loadUrl(modelUrl); // GLB/OBJ/FBX按URL扩展名识别；必要时显式第二参格式
viewer.configureNavigation({
  presets: calibratedFivePresets, // B提供真实房屋对应的5个CameraPose
  spawnFeet: calibratedFootPosition, // 世界脚底坐标，不是眼睛坐标
  lookAt: calibratedLookAt,
});
// viewer.registerModule(featureModule); // 模型+readState均已就绪后

// UI预设：先写store.activePresetCamera，再viewer.goToPreset(id)。
// 显式调用保证同一ID反复点击也能重返视点；不要在onMetrics里回写相机预设。
// viewer.setNavigationMode('walk' | 'orbit')：技术相机模式，不新增HouseState字段。
// viewer.focusSelection() / viewer.frameModel()：用户操作时调用，异常需提示。
// store.resetAll(); viewer.reset(); // 统一重置，Viewer不私自重置Store。
// Vue onBeforeUnmount：viewer.dispose();
```

注意：

- 调试白材质与太阳方位接口仅供技术验收；舒适功能仍须通过Store驱动正式FeatureModule。
- 业务模块实现冻结的同步init/update/reset/dispose；异步模型先加载完再register。
- 更换模型会销毁旧模型关联模块，需针对新root重新注册；LoadedModel独占自己所有scenes/资源，不接受外部共享资源交给它释放。
- 漫游碰撞为静态三角快照。B需保留墙体、地板、门洞几何，按米制导出；动态人物/粒子等可将父节点 `userData.collidable=false` 排除。门开合改变通行状态后须重建碰撞快照，不能假称旧快照会自动更新。
- 本轮不修改C的App、Store、HUD、图表或B的正式资产；真正Gate1需要这些模块在dev联合运行。

## 6. 本轮之后仍需的验收

1. B交付住宅白模后：校准真实客厅/厨房/主卧/屋顶坐标、站立点、门洞与墙体碰撞、太阳阴影尺度。
2. C接入后：正式Store选中/视点/重置、HUD及图表联动，完成全组Gate1。
3. Phase2：真实感天空、进一步阴影优化、24h采光/通风/节能窗对比；本轮没有把这些宣称为完成。
4. 正式场景性能与跨机无Node分发包，分别需要完整资产和成员C的打包交付，不用测试场FPS代替。

## 7. 正式接线（A 的集成层，2026-12-10）

- `src/core/HouseScene.ts`：组合根。唯一 `new HouseViewer` 的地方，注入 `readState()`、
  `setSelectedObject()`、`setFps()`，通过可替换的 `SceneComposer`（默认为成员 B 的
  `mountFurnishedHouse`）装配资产，再注册 `ComfortModule`。房屋已显示但人物/绿色子模块失败时
  进入 `degraded` 继续渲染，不黑屏。
- `src/core/daylight.ts`：纯函数，把 C 的太阳几何换算成主光/环境光/天空/曝光参数。
- `src/core/SceneStatusOverlay.ts`：加载中/降级/失败提示 + 重试 + 漫游开关（WASD），
  仅用内联样式与 HUD 的 CSS 变量，不新增全局样式。
- `src/main.ts`：在 `#good-house-canvas-container` 内挂载 `HouseScene`；HouseScene 走动态
  `import()`，HUD 首屏不被 Three.js 拖慢。这样接线完全落在成员 A 的文件内，不改 App.vue。
  若 C 更愿意在 App.vue 内以组件方式接入，删除 `mountScene()` 即可。
- `src/modules/comfort/`：`ComfortModule`（24h 光照 + 开窗气流）。窗扇几何动画等 B 提供铰链
  信息后再补，见该目录 README。
- 验证：`npm run build`（含严格类型检查）通过；`node src/core/tests/*.test.mjs` 各自直跑
  71 项全绿（新增 `comfort.test.mjs` 8 项）。沙箱内无浏览器，帧率与画面仍待本机实测。
