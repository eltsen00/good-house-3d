# 绿色系统接入

`FurnishedHouseScene` 加载房屋后注册 `SolarPowerFlow` 和 `GardenRainwater`。每项效果使用一个可复用的 Three.js 粒子层。屋顶预设可同时查看东侧的光伏与雨水路径。

- **光伏**读取 `green.solarEnabled` 和 `green.solarPowerKw`，发电时在光伏板、东侧导管、逆变器和储能箱之间播放金色流光。别墅 `SolarPanel_Roof` 的规格为 10 块 × 420 Wp，流光按 4.2 kWp 归一化。界面读取 Pinia 的实时功率，共享仿真以 2.6 kW 为基准，上限 2.75 kW，仍需与 C 核对。
- **雨水**读取 `green.rainwaterRecycleActive`，开启时模拟檐沟收集和回用。别墅从 `Garden_Drip` 读取演示进水量 255.5 L/min、滴灌用水量 0.5 L/min、初始储水量 315 L 和可用容量 400 L。约 20 秒模拟时间后水满，开始播放雨水花园溢流。`setCollectedRainfallLitresPerMinute` 可设置联调场景的净入流。
- `GardenRainwater` 按实际模拟出水累加 `green.waterSavedLiters`。关闭回用保留已节约水量，绿色重置清零并恢复储水初值。跨模块重置时，通过 `viewer.reset()` 同步复位。共享仿真重算时仍会写入预设节水量，三维模块在下一帧恢复实际累计值，需与 C 统一数据来源。
