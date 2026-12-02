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
- 我当前负责的角色与独占目录是：【成员 A/B/C/D 及对应目录】。
- **严禁**修改我独占目录之外的任何文件；**严禁**私自修改 `src/types/houseState.ts` 或 `package.json`。
- 如需新增全局状态字段，先输出字段建议以便提交给成员 A 评审，不要直接改动公共契约。

## 4. 代码与图形学红线
1. 严禁用基础几何体代码手搓整栋建筑或用机器人替代真人角色。
2. 严禁假联动：所有视觉表现必须绑定 Pinia `HouseState`，所有 3D 模块必须实现 `FeatureModule` 的 `reset()` 与 `dispose()` 方法。
3. 性能红线：禁止在 `update(deltaSeconds)` 渲染循环中频繁 `new THREE.Vector3()` 或创建材质/几何体；保证平均帧率 ≥ 25 fps。
4. 类型安全：严格遵守 TypeScript 严格模式，不留 `any` 与未处理的异步异常。
