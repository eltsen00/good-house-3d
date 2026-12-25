# 住户角色

## 当前别墅住户 · 小林

页面使用本地的 `lin.glb`。以原版 Remy 住户的身体和 67 骨骨架为基础，调整脸型、五官、肤色和衣色，调整细框眼镜。新版短发采用 [MakeHuman 系统资产](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) 的 short02，使用 [CharacterCreator 导出的网格和纹理](https://github.com/kblood/CharacterCreator/blob/master/output/hair_short02.glb)，按头型重新适配并绑定头骨。保留原版 `resident.glb`，方便组内对照。

沿用待机、行走、挥手和跌倒。新版步行改用 [Mixamo Walk](https://github.com/MisterYI/deevid-mixamo-assets/blob/main/anim/Walk.glb)，逐帧校准支撑脚、脊柱、手腕和手指，完整双步约 1.512 米。另从 [Mixamo 动作归档](https://github.com/MisterYI/deevid-mixamo-assets/tree/main/anim) 选取 [Jogging](https://github.com/MisterYI/deevid-mixamo-assets/blob/main/anim/Jogging.glb) 和 [Jump](https://github.com/MisterYI/deevid-mixamo-assets/blob/main/anim/Jump.glb)，按骨骼重定向，去除水平位移并按鞋底高度校准。两个动作以 `Run`、`Jump` 嵌入模型，页面无需联网下载。来源与使用说明见下方。

进入漫游后按 V 切换到第三人称。WASD 行走，按住 Shift 跑步，空格跳跃。地面动作按实际移动速度播放，跳跃动作跟随碰撞控制器的起跳、腾空和落地进度。两个新增动作只用于手动漫游，安全联动与自动巡游仍使用原来的四种状态。

## 原始住户与预览

`resident.glb` 中的住户 `Character_Resident` 身高约 1.76 m，保留 67 根骨骼。眼球和皮肤分别使用独立材质，眼皮与睫毛共用 `Blink` 形态键动画。待机时会眨眼和小幅转头，挥手时手掌在脸侧摆动。客厅灯和日照时间控制肤色补光，地面接触阴影跟随双脚、骨盆和头部。

[别墅客厅四个动作与夜景演示](previews/resident-in-living-room.mp4) · [面部近景](previews/resident-portrait.jpg) · [挥手](previews/resident-wave.jpg) · [夜景](previews/resident-night.jpg)

角色资产约 3.35 MB，含 35,196 个三角面、7 个渲染图元、7 种材质和 11 张贴图，最长边 2048 px。视频由浏览器按固定时间步长录制，不能用于衡量实时帧率。[旧版服装和站姿对照](previews/resident-comparison.jpg)仅供回顾。

- 人物是 Adobe Mixamo 的 Remy。模型来自 [Remy 的原始 FBX 归档](https://huggingface.co/datasets/GbotHQ/mixamo-characters/blob/main/Remy.fbx)，经比例校准、衣袖和发束调整、动作重定向及 Draco 压缩后导出。
- 动作源为 Mixamo 的 `Idle`、`Walking`、`Waving` 和 `Dying`，源文件索引见 [Mixamo 动作归档](https://github.com/MisterYI/deevid-mixamo-assets)。本项目将最后一段用作倒地安全演示。角色和动作的使用条件见 [Adobe Mixamo 官方说明](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)。

## 与 `dev` 对接

1. 正式页面由 `src/main.ts` 挂载 `HouseScene`。它创建 `HouseViewer`，从 Pinia 读取状态，并将选中对象和帧率回写同一个 Store。
2. `HouseScene` 调用 `src/modules/character/FurnishedHouseScene.ts` 中的 `mountFurnishedHouse(viewer, signal)`，加载别墅与住户，配置视角和漫游出生点，注册室内光影、性能调节、人物动画与绿色效果。装配函数订阅 Pinia 的 `resetGreen` 和 `resetAll`，场景停止时通过 `signal` 解除订阅。
3. 模块读取 `state.character.currentAction` 和 `state.character.patrolEnabled`。`Walk` 配合 `patrolEnabled` 沿一层客厅地毯旁的木地板以约 1.19 m/s 行走，两端沿半径 0.32 m 的圆弧连续折返。`Wave` 朝客厅预设视点挥手一次后恢复 `Idle`。安全面板通过公共状态触发 `Fall`，住户根据所在位置朝通道较长的一端倒下并保持最终姿势。C 的 `resetAll` 执行后调用 `viewer.reset()`，同步恢复视角、人物位置和动作。
