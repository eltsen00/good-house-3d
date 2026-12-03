# 住户角色

`resident.glb` 是供《好房子》使用的住户 `Character_Resident`。资源包含 67 根骨骼，其中 2 根用于眼部。待机、行走、挥手和倒地对应 `Idle`、`Walk`、`Wave` 和 `Fall`。角色待机身高约 1.76 m，14,292 个三角面，6 个渲染图元，GLB 约 1.34 MB，贴图最长边 1024 px。

- 人物是 Adobe Mixamo 的 Remy。模型来自 [Remy 的原始 FBX 归档](https://huggingface.co/datasets/GbotHQ/mixamo-characters/blob/main/Remy.fbx)，经比例校准、减面、动作重定向和 Draco 压缩后导出。
- 动作源为 Mixamo 的 `Idle`、`Walking`、`Waving` 和 `Dying`，源文件索引见 [Mixamo 动作归档](https://github.com/MisterYI/deevid-mixamo-assets)。本项目将最后一段用作倒地安全演示。角色和动作的使用条件见 [Adobe Mixamo 官方说明](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)。

## 与 `dev` 对接

1. 创建 `HouseViewer` 时传入 `readState: () => store.$state`。先用 Viewer 加载 `models/house.glb`，再用独立的 `ModelLoader.loadUrl()` 加载 `models/character/resident.glb`，资源地址以 `import.meta.env.BASE_URL` 为前缀。
2. 将 `LoadedModel` 传入 `new ResidentCharacter(asset)`，再调用 `viewer.registerModule(resident)`。模块接管角色资源，随房屋卸载时释放。若构造或注册失败，调用 `asset.dispose()`。重新注册时重新加载角色资产。
3. 模块读取 `state.character.currentAction` 和 `state.character.patrolEnabled`。`Walk` 配合 `patrolEnabled` 在客厅往返，`Wave` 单次播放后恢复待机，`Fall` 保持最终姿势。D 的安全模块可通过公共状态触发 `Fall`。应用的一键重置将状态恢复为 `Idle` 并调用 `viewer.reset()`。
