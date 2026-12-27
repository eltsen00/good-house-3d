# 绿色系统接入

`FurnishedHouseScene` 加载房屋后注册 `SolarPowerFlow` 和 `GardenRainwater`。每项效果使用一个可复用的 Three.js 粒子层。屋顶预设可同时查看东侧的光伏与雨水路径。

- **光伏**读取 `green.solarEnabled` 和 `green.solarPowerKw`，发电时在光伏板、东侧导管、逆变器和储能箱之间播放金色流光。别墅 `SolarPanel_Roof` 的规格为 10 块 × 420 Wp，流光按 4.2 kWp 归一化。界面读取 Pinia 的实时功率，共享仿真以 2.6 kW 为基准，上限 2.75 kW，仍需与 C 核对。
- **天气演示** 开启模拟降雨后保留当前机位，街道、庭院、屋顶和远景同时下雨。云层、雾和阳光平滑过渡。雨丝和落地飞溅共用一个静态顶点缓冲。光伏板按实际网格在初始化时采样，其他遮挡按别墅坐标和高度近似，建筑改动时需同步检查 `RainShower.ts` 的 `rainSurface`。演示天气不改变课程光伏计算模型。
- **雨水**由 `green.raining` 控制降雨，`green.rainwaterRecycleActive` 单独控制滴灌。停雨后可用存水灌溉，在绿色面板可选择 60 倍速。别墅从 `Garden_Drip` 读取演示进水量 255.5 L/min、滴灌用水量 0.5 L/min、初始储水量 315 L 和可用容量 400 L。约 20 秒模拟时间后水满，开始播放雨水花园溢流。`setCollectedRainfallLitresPerMinute` 可设置联调场景的净入流。
- `GardenRainwater` 按实际模拟出水累加 `green.waterSavedLiters`。关闭回用保留已节约水量，绿色重置清零并恢复储水初值。跨模块重置时，通过 `viewer.reset()` 同步复位。累计回用量来自水量平衡计算，调时不会覆盖计量。绿色页以外隐藏流向标注及流光，降雨与灌溉状态保留。
