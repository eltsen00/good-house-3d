# 绿色系统接入

`FurnishedHouseScene` 加载房屋后注册 `SolarPowerFlow` 和 `GardenRainwater`。每项效果使用一个可复用的 Three.js 粒子层。屋顶预设可同时查看东侧的光伏与雨水路径。

- **光伏**读取 `green.solarEnabled` 和 `green.solarPowerKw`，发电时在光伏板、东侧导管、逆变器和储能箱之间播放金色流光。阵列规格从 `SolarPanel_Roof` 读取，当前为 6 块 × 405 W，额定 2.43 kWp。C 的光伏模型和图表沿用这一额定值。
- **雨水**读取 `green.rainwaterRecycleActive`，开启时模拟檐沟收集和回用。默认净入流 3 L/min，滴灌设计用水 0.5 L/min，储水初值 120 L，容量 400 L。水满才播放雨水花园溢流，`setCollectedRainfallLitresPerMinute` 可设置联调场景的净入流。
- `GardenRainwater` 按实际模拟出水累加 `green.waterSavedLiters`。C 的派生计算应保留这个累计值，仪表直接读取。关闭回用保留已节约水量，绿色重置清零并恢复储水初值。跨模块重置时，通过 `viewer.reset()` 同步复位。
