# “好房子”三维可视化系统（good-house-3d）

> 中山大学计算机图形学大作业二：《“好房子”三维可视化系统》  
> 周期：2026-12-01 至 2026-12-14（14 天）

## 三层别墅接手入口

[运行、操作、成员交接和实测记录](docs/A-三层别墅交接.md) · [人物与动作来源](public/models/character/README.md)

## 技术栈（已锁定）

- **3D 渲染**：Three.js (WebGL) + TypeScript
- **前端框架与状态**：Vue 3 + Pinia + Vite
- **数据可视化**：ECharts（雷达图 / 仪表盘 / 24小时对比折线图）
- **3D 资产**：Blender 校准导出（GLB/OBJ/FBX）+ Mixamo 真人骨骼模型
- **交付形态**：Vite 静态生产打包 + 跨平台一键本地启动脚本

## 核心文档导航

- 完整分工、排期与 100 分验收清单：[docs/分工与验收方案.md](./docs/分工与验收方案.md)
- 全组共享 AI 开发约束：[AI_CONTEXT.md](./AI_CONTEXT.md)
- 全局状态与模块接口契约：[src/types/houseState.ts](./src/types/houseState.ts)

## 团队协作与分支规范

### 1. 仓库分支结构
- `main`：受保护发布分支，仅保存通过 QA 验收的可独立运行版本（禁止直接 push，须通过 PR 审核合并）。
- `dev`：日常集成分支，每 2 天集成联调一次（禁止直接 push，须通过 PR 审核合并）。
- 成员个人开发分支：
  - 成员 A（3D 渲染底座 & 交互 & 舒适）：`feat/a-core`
  - 成员 B（3D 资产 & 真人动画 & 绿色）：`feat/b-assets`
  - 成员 C（Pinia & HUD UI & ECharts & 打包）：`feat/c-ui`
  - 成员 D（安全 & 智慧 & QA & 答辩）：`feat/d-safety-smart`

### 2. 快速开始
```bash
# 1. 克隆仓库
git clone https://github.com/eltsen00/good-house-3d.git
cd good-house-3d

# 2. 切换到集成分支或自己的开发分支（以成员 A 为例）
git checkout dev
git checkout feat/a-core
```

### 3. PR 合并要求
1. 每次提交 PR 合入 `dev` 前，须确认**未越权修改他人独占目录**。
2. 本地自测控制台 `0 Error`、平均帧率 ≥ 25 fps，且 `npm run build` / `vue-tsc --noEmit` 零报错。
3. 至少获得 1 名队友（成员 D 或成员 A）Approve 且所有 Review 意见已解决后方可 Merge。
