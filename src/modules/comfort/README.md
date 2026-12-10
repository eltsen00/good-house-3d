# 「舒适」模块（成员 A 独占：`src/modules/comfort/`）

## 已实现

- `ComfortModule`：`FeatureModule` 实现，`id = 'comfort'`。每帧从 `update(dt, state)` 的
  `state.comfort.sunHour` 拉取时间，映射为太阳方向、光强、色温、天空/环境光与曝光
  （`HouseViewer.setDaylight()` 门面），阴影随之实时移动。
- `AirflowField`：单一 `Points` 绘制批次的对象池（180 粒子，零逐帧分配）。`state.comfort.windowOpen`
  为真时，以 `Window_LivingRoom`（缺省回退到第一个 `Window_*` 节点）为锚点向室内送风；
  关窗后淡出并停止更新。
- 纯函数 `src/core/daylight.ts#computeDaylight()`：把 C 的 `computeSunGeometry()`（太阳高度/方位、
  辐照度）换算成渲染参数，可在 Node 中单测（见 `src/core/tests/comfort.test.mjs`）。

## 尚未实现（等资产定稿）

1. **开窗/关窗的窗扇几何动画**：需要模型给出铰链点与开启轴。当前模型 `Window_*` 只是整体节点，
   盲目绕自身原点旋转会出现窗扇“飞出墙面”的穿帮。建议由成员 B 在其中任选其一导出：
   - 增加 `Window_<Room>_Hinge` 空节点（窗扇子节点挂其下），或在窗扇节点 `userData` 写
     `{ openAxis: 'y', openMaxAngle: 1.1, openDirection: 1 }`；
   拿到后本模块加一个 `WindowRig` 即可，不影响现有接线。
2. **节能窗对比的 3D 表现**：`ecoWindowEnabled` 目前只在 C 的仿真里影响照度/噪音/温度，
   3D 侧想表现双层 Low-E 玻璃需要资产支持（双层玻璃或独立玻璃面），否则只能改材质透明/反射率，
   观感收益低且可能破坏 B 的材质风格，暂不做。
3. **窗帘开合**属于「智慧」模块（成员 D），已在 `Curtain_LivingRoom_Left/Right` 等节点上具备条件，
   本模块不越权处理。

## 接线方式

```ts
// HouseScene 内部（成员 A 的 src/core/HouseScene.ts）
viewer.registerModule(new ComfortModule(viewer));
```

模块只依赖 `setDaylight()` 这一窄接口和 `HouseState`，不持有 renderer / Store，符合公共契约
`FeatureModule` 的 `init / update / reset / dispose` 生命周期。
