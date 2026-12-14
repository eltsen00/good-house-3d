# 别墅在线家具素材与授权

本目录只保留正式页面正在使用的 4 件在线成品模型。模型文件保持下载时的原始 GLB 内容，运行时由 Three.js 加载；没有使用 Blender 重新制作网格，也没有重绘贴图。

| 槽位 | 文件 | 原作者与来源 | 许可 | 三角面 | 贴图 |
|---|---|---|---|---|---:|
| 客厅沙发 | [GlamVelvetSofa.glb](seating/GlamVelvetSofa.glb) | Eric Chadwick，© 2021 Wayfair, LLC，[Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/GlamVelvetSofa) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，原 LICENSE 见 [上游许可说明](https://github.com/KhronosGroup/glTF-Sample-Assets/blob/main/Models/GlamVelvetSofa/LICENSE.md) | 4,196 | 1024 法线贴图；运行时以内置 Champagne 变体为基础调成暖沙色 |
| 客厅茶几 | [modern_coffee_table_01.glb](tables/modern_coffee_table_01.glb) | Amin，[Poly Haven](https://polyhaven.com/a/modern_coffee_table_01) | CC0 1.0 | 4,504 | 1024 基础色 / 法线 / 粗糙度贴图 |
| 茶几摆件 | [potted_plant_04.glb](decor/potted_plant_04.glb) | James Ray Cock，[Poly Haven](https://polyhaven.com/a/potted_plant_04) | CC0 1.0 | 8,929 | 1024 基础色 / 法线 / 粗糙度贴图 |
| 茶几摆件 | [ceramic_vase_03.glb](decor/ceramic_vase_03.glb) | James Ray Cock，[Poly Haven](https://polyhaven.com/a/ceramic_vase_03) | CC0 1.0 | 11,136 | 1024 基础色 / 法线 / 粗糙度贴图 |

合计 7.36 MB、28,765 个索引三角面、9 个可渲染 primitive。原模型附带的展示用灯光在运行时移除，统一使用别墅的太阳、室内补光和距离场遮蔽。

正式加载位置在 `src/modules/character/VillaFurniture.ts`，由 `FurnishedHouseScene.ts` 接入；对应旧节点 `Living_Sofa_Main_1`、`Living_CoffeeTable` 仅隐藏，未破坏原别墅模型。
