# AI_CONTEXT.md — “好房子”三维可视化系统开发约束

## 1. 已锁定技术栈（严禁擅自更改）
- 项目：中山大学计算机图形学大作业二《“好房子”三维可视化系统》
- 技术栈：TypeScript + Vite + Vue 3 + Pinia + Three.js (WebGL) + ECharts
- 交付形态：Vite 静态生产构建 + 一键本地启动脚本
- 场景：现代单层两室一厅带庭院；人物为 Mixamo 真人骨骼模型。

## 2. 空间与命名规范
- 坐标系：Y 轴朝上，1 单位 = 1 米，房屋地面中心位于世界原点 (0, 0, 0)。
- 节点命名：Window_* / Door_* / Light_* / Curtain_* / AC_* / Sensor_* / SolarPanel_* / RainPipe_* / Character_Resident。

## 3. 模块权限边界
- 当前初始化会话的角色是：**成员 A**；后续成员使用 AI 前必须声明自己的真实角色，不能沿用成员 A 的权限。
- 成员 A 独占：`src/core/`、`src/types/`、`src/modules/interaction/`、`src/modules/comfort/`、`src/main.ts`；维护公共契约、依赖和工程配置。
- 成员 B 独占：`public/models/`、`public/textures/`、`src/modules/character/`、`src/modules/green/`。
- 成员 C 独占：`src/store/`、`src/ui/`、`src/charts/`、`scripts/`、`src/App.vue`；`vite.config.ts` 由 A/C 协作维护。
- 成员 D 独占：`src/modules/safety/`、`src/modules/smart/`、`docs/`；`README.md` 由 C/D 维护。
- **严禁**越权修改他人目录；`src/types/houseState.ts` 和 `package.json` 仅由成员 A 统一维护，其他成员不得私自改动。
- Phase 0 唯一入口特例：成员 A 经用户确认创建最小 `src/App.vue`，仅作启动占位，后续交还成员 C；不创建业务 Store、HUD 或图表。
- 如需新增全局状态字段或第三方依赖，先输出建议交成员 A 评审，不得自行修改公共契约或依赖清单。

## 4. 代码与图形学红线
1. 严禁用基础几何体代码手搓整栋建筑或用机器人替代真人角色。
2. 严禁假联动：所有视觉表现必须绑定 Pinia `HouseState`，所有 3D 模块必须实现 `FeatureModule` 的 `reset()` 与 `dispose()` 方法。
3. 性能红线：禁止在 `update(deltaSeconds)` 渲染循环中频繁 `new THREE.Vector3()` 或创建材质/几何体；保证平均帧率 ≥ 25 fps。
4. 类型安全：严格遵守 TypeScript 严格模式，不留 `any` 与未处理的异步异常。

## 5. 冻结契约 v1.0.0（2026-12-01）
- 唯一接口来源：`src/types/houseState.ts`；现有 `HouseState` 字段、四组联合类型和 `FeatureModule` 生命周期签名全部保留。
- `HouseState` 唯一运行时数据源由成员 C 在 `src/store/useHouseStore.ts` 中实现；禁止各模块另建一份业务状态。入口仅注册 Pinia，不提供模拟状态和随机图表数据。
- `comfort.sunHour` 范围统一为 **0–24 小时**，24 与 0 同为午夜，满足全天采光要求；原方案代码块中的 6–20 为旧注释，不再作为范围依据。本次未新增或删除状态字段。
- 单位遵循类型注释：温度 °C、湿度 %、噪音 dB、光照 lux、功率 kW、电量 kWh、水量 L；`scores` 为 0–100，`fps` 为非负实测帧率。
- `smart.lightColorTemp` 为 2700–6500 K，`smart.curtainOpenRatio` 为 0–1；输入范围校验和复位默认值由成员 C 的 Store 统一负责。
- `FeatureModule.init(scene, rootModel)` 为同步挂载；模型异步加载、失败处理应在调用前完成。`update(deltaSeconds, state)` 的时间单位为秒；`reset()` 恢复模块效果，`dispose()` 释放监听器与自有 GPU 资源，不销毁其他模块共享资源。
- 暂不新增灯光亮度、历史曲线或角色控制器等公共字段/接口。后续如有需要，先提交明确提案给成员 A，再同步全组、更新本文件版本并走 PR；其他成员不得用私有副本规避契约。
- 本次“冻结”指确立 Phase 0 协作基线，不代表已获得全组评审；PR 合并和团队通知后生效。

## 6. Phase 0 工程基线与协作入口
- Node.js：`^22.12.0 || >=24.0.0`（推荐 24 LTS）；npm ≥ 10。核心依赖固定精确版本，提交 `package-lock.json`，团队统一使用 npm，不混用其他锁文件。
- 首次安装：`npm ci`；开发：`npm run dev`；类型检查：`npm run typecheck`；生产构建：`npm run build`；本地预览：`npm run preview`。
- `npm run build` 先执行 `vue-tsc --noEmit` 与配置文件的 TypeScript 检查，再执行 Vite 构建。`@/` 映射至 `src/`；`base: './'` 支持子路径静态部署，构建产物仍须经 HTTP 服务运行，不能以 `file://` 直接打开。
- Three.js、ECharts 已列入依赖，但空白页不创建渲染场景或图表，也不显示假 FPS、假评分；功能分别由对应成员后续实现。
- 资产、Draco 解码资源、跨平台无 Node.js 启动包尚未交付，不属于 Phase 0 完成项。
- 当前工作分支：`feat/a-core`，集成目标：`dev`。本次依照用户确认推个人分支并准备 PR，不直接推 `dev`，不得强推或绕过分支保护。
- 推送前必须本地构建通过并在浏览器运行验证；PR 由成员 A/D 依协作规范审核，合并后通知全组同步契约。
