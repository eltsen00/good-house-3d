# 住户角色

`resident.glb` 是供《好房子》使用的住户 `Character_Resident`。资源包含 67 根骨骼，其中 2 根用于眼部。待机、行走、挥手和倒地对应 `Idle`、`Walk`、`Wave` 和 `Fall`。角色直立比例约 1.76 m，屈膝待机姿势约 1.65 m。GLB 约 1.34 MB，含 14,292 个三角面和 6 个渲染图元，贴图最长边 1024 px。

- 人物是 Adobe Mixamo 的 Remy。模型来自 [Remy 的原始 FBX 归档](https://huggingface.co/datasets/GbotHQ/mixamo-characters/blob/main/Remy.fbx)，经比例校准、减面、动作重定向和 Draco 压缩后导出。
- 动作源为 Mixamo 的 `Idle`、`Walking`、`Waving` 和 `Dying`，源文件索引见 [Mixamo 动作归档](https://github.com/MisterYI/deevid-mixamo-assets)。本项目将最后一段用作倒地安全演示。角色和动作的使用条件见 [Adobe Mixamo 官方说明](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)。

## 与 `dev` 对接

1. 在 C 的画布容器中创建 `HouseViewer`，传入 `readState: () => store.$state`，并把选中对象和帧率回写同一个 Pinia Store。
2. 调用 `src/modules/character/FurnishedHouseScene.ts` 的 `mountFurnishedHouse(viewer, signal)`。它按当前 Vite 基础路径加载房屋与住户，注册人物动画和两项绿色效果，并配置视角、漫游出生点和投影范围。将返回的绿色复位回调接到 C 的 `resetGreen`。页面退出时先取消加载，再调用 `viewer.dispose()`。
3. 模块读取 `state.character.currentAction` 和 `state.character.patrolEnabled`。`Walk` 配合 `patrolEnabled` 在客厅往返，`Wave` 单次播放后恢复待机，`Fall` 保持最终姿势。安全面板通过公共状态触发 `Fall`。C 的 `resetAll` 执行后调用 `viewer.reset()`，同步恢复视角、人物位置和动作。
