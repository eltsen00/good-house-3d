# collision-world：导航技术测试场，非正式住宅

本夹具用于成员 A 三维底座的模型加载、白材质观察、相机及碰撞导航技术验证。**不是住宅、不是两室一厅，没有可据以命名的真实卧室/客厅**；不替代成员 B 正式资产交付。只读检查时 `public/models/` 只有占位文件。没有手搓建筑，没有修改其他成员目录。材质替换和入口集成由调用方负责。

## 原始资产与许可

- 原始文件：[collision-world.glb](./collision-world.glb)，完整保留官方原文件与其嵌入 PNG，没有重新建模/改材质/转换。
- 固定版本下载 URL：<https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/models/gltf/collision-world.glb>
- 原作者/贡献者：**Paul Brunt（GitHub: supereggbert）**。资产历史 Atom 仅有 2020-12-05 的初次提交：<https://github.com/mrdoob/three.js/commit/87948e3fb1d14ad5c8e27b67def8e479780b0292>，标题 `Simple collision example`，同时新增该模型、Octree/Capsule 和碰撞示例；提交 patch 的 From 为 Paul Brunt。
- 历史 URL：<https://github.com/mrdoob/three.js/commits/r187/examples/models/gltf/collision-world.glb.atom>；留档：[collision-world.history.atom](./collision-world.history.atom)。
- 当前官方使用示例：<https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/games_fps.html>；留档：[collision-world.source-example.html](./collision-world.source-example.html)。仅供来源证据，不是新增调试入口。
- 许可依据：官方 three.js r187 仓库顶层 **MIT**，Copyright © 2010–2026 three.js authors，<https://raw.githubusercontent.com/mrdoob/three.js/r187/LICENSE>，完整留档：[collision-world.LICENSE.txt](./collision-world.LICENSE.txt)。资产由上述提交直接作为该 MIT 项目碰撞示例贡献，没有附带另一份资产专有许可证或相反声明；GLB 的 asset 元数据也没有单独 copyright 字段。这里明确记录许可是**仓库 MIT 与原始贡献历史**，不是声称找到资产独立 CC0/CC-BY 声明。再分发必须保留 MIT 版权与许可文本及本归属说明。
- 94,556 bytes（92.34 KiB）；SHA-256：`07524c7fd5829c6dc354d0b129f78943c47a8737d141496c6d611f5ee2d00864`。
- 1 mesh / 1 primitive / 1 material，2,478 position records，1,754 triangles；单个嵌入 PNG；无 glTF 扩展、无 Draco、无需外部贴图网络访问。

简要排查了住宅 CC0/室内模型与 Khronos 资产索引，未找到同时满足直接可靠来源、明确可再分发、轻量、可核验室内步行的简单住宅；不从聚合站收录版权不明资源。依任务允许采用官方导航场，不无限搜索。正式住宅仍需 B 提供。

## 坐标和集成

使用**原始 GLB 场景变换**，不要仅将 accessor min/max 当作世界包围盒：原节点有 scale `(0.5,0.5,0.5)` 与 translation `(7.67926025390625,-5.592729568481445,26.37653923034668)`。

- world bounds min `(-15.2037391663,-2.9039840698,-14.1264705658)`
- world bounds max `(19.1541137695,5.6960792542,20.2313842773)`
- size `(34.3578529358,8.6000633240,34.3578548431)`
- **地面不是统一 y=0**；中央平地 floorY `-1.7448`，高台 `.7779`。这里按场景单位测试，不证明艺术资产本身有实际住宅米制尺寸。
- 推荐出生：脚底 `(-4,.7979,4)`（地面 `.7779` 上留 `.02`），相机 `(-4,2.4279,4)`，lookAt `(-4,2.4279,-2)`（眼高 1.65）。
- 可从上一级元数据导入 `collisionWorldFixtureMetadata`。调用方使用 Vite `?url` 导入 GLB，白材质切换自行集成。**如果 viewer 重心归零/缩放模型，必须对所有坐标做同样变换后再使用**。

### 五个测试视点（不是五个房间）

| 视点 | 相机 position | lookAt | 实测 floorY |
|---|---|---|---|
| 西侧平台 | `(-10,2.132,12)` | `(-10,2.132,16)` | `.4820` |
| 中央高台 | `(-4,2.4279,4)` | `(-4,2.4279,-2)` | `.7779` |
| 下层平地 | `(0,-.0948,0)` | `(4,-.0948,0)` | `-1.7448` |
| 东侧通道 | `(16,1.9198,0)` | `(16,1.9198,-6)` | `.2698` |
| 东侧通道端部 | `(16,1.9198,-10)` | `(16,1.9198,-4)` | `.2698` |

五点均独立确认地板朝上、人体胶囊不穿几何、眼位到 lookAt 线段不被 Octree 首个正面交点遮挡。**没有证明五点彼此全连通**；预设切换属于传送，不应伪称房间之间可步行。

## 几何验证范围与局限

本次实际执行 Node + 已安装 Three r187，对 GLB JSON/BIN accessor 建立同样的 BufferGeometry，应用原节点 scale/translation，构建官方 Octree；没有下载依赖。另用官方 `GLTFLoader.parseAsync` 成功解析完整 GLB（Node 中通过 loader 插件明确跳过纹理解码），再次确认 1 mesh、1,754 triangles 与完全一致的 bounds，并校验打包后 SHA-256。不是浏览器视觉验收，也不是完整导航控制器实跑。

1. 遍历 1,754 个三角形计算世界包围盒。
2. 从 y=20 发出向下射线采样支撑点并检查 normal.y；通过 `Octree.capsuleIntersect` 检查半径 `.35`、人体总高 `1.8` 的直立胶囊。胶囊下端球心为 floor+.36（留 .01 空隙），上端球心 floor+1.45；无碰撞或穿透深度 <.001 才算 clear。
3. 四条保守中心线以最多 `.1` 单位间隔采样，共 **464 个样本**，全部地板 normal.y=1、相邻地板高度差=0，且胶囊 clear：
   - 西侧平台 `(-10,.482,12) → (-10,.482,16)`：41 点 / 4 单位。
   - 中央高台 `(-4,.7779,4) → (-4,.7779,-8)`：121 点 / 12 单位，推荐 WASD 起步通道。
   - 下层平地 `(0,-1.7448,0) → (4,-1.7448,0)`：41 点 / 4 单位。
   - 东侧通道 `(16,.2698,16) → (16,.2698,-10)`：261 点 / 26 单位。
4. 同时发现不可盲走的区域：`(0,8)` 采样是坡面且胶囊碰撞；`(8,8)` 同样失败；西平台往 z<7.3 的 x=-12 线失败；跨场 x=-10→16,z=16 的直线路径有障碍和大落差；下层平地 x>4.2,z=0 遇障碍。**未声称整个 bounds 都是可通行区域**。
5. 视线只检验中心射线，不保证整个相机视锥/near plane 完全不贴墙；Octree 方法使用其官方正面三角形相交约定，没有额外双面碰撞求解、动态门、楼梯导航、坡度控制、完整网格拓扑或全场连通性证明。具体 WASD 实现需浏览器验收，遇越界应复位。

## 补充：真实 WalkController 稳定顶墙验收点

后续补验使用新加入的实际 `WalkController` / `WalkCollisionWorld`，Vite SSR 导入，在 Node 中模拟已聚焦 canvas 的 W 键；仍使用原 GLB 几何，**未修改资产、controller 或 UI**。这补充了上面的静态采样，但仍不是浏览器视觉验收。

- 脚底输入 spawn：`(16,.2898,0)`；该点通过 controller 的地面、脚印四周支撑与净空验证，`enter()` 会校准到 floor+.002。
- 调用 `enter()` **之前**设 camera position `(16,1.8718,0)`、lookAt `(20,1.8718,0)`，保持水平朝 **+X**；enter 保留 yaw、按实际 eyeHeight 重设眼位。W 因此向墙走。
- 前方约 `1.02609` 单位的竖墙：平面 **x=`17.02608871459961`**，朝内法线 `(-1,0,0)`；实测墙面 z 覆盖 `[-4.8862323761,1.5493774414]`，y 范围 `[.2697691917,1.9897570610]`，高 `1.7199878693`，足以挡住默认 1.7 高人体。
- 默认参数 radius `.25`、height `1.7`、eyeHeight `1.6`、speed `2.8`。持续 W 共 **600 帧 × 1/60 秒 = 10 秒**，约 `.5` 秒起已稳定顶住墙，1/2/5/10 秒采样位置一致。
- 预期最终脚底 **`(16.7760877146,.2697701917,.0000239763)`**；预期相机 **`(16.7760877146,1.8697701917,.0000239763)`**。允许约 `.003` 数值误差。关键判定 `x≈wallX-radius=16.776088`，不能穿过墙，不能回到 spawn x=16，Y 不应下坠。
- 实跑 `active=true`、messages 空数组，未出现越界回出生点消息；确认为顶墙而不是跌落复位。极小 z 漂移约 `.000024`，不影响判定。
- 此次没有确认真实门洞/1m+开口的边界与贯穿路线，不把此前宽敞通道伪称门洞；优先用这个顶墙点完成浏览器可见验收。
- 该点也已新增到 [fixtureMetadata.ts](../fixtureMetadata.ts) 的 `wallAcceptance`，不替换原来的五测试视点。

机器可读原始数值见 [collision-world.verification.json](./collision-world.verification.json)。初始检查脚本留在任务允许的本地 `.core-check.local` 内，不属于产品运行时；补充 controller 探测直接以内存脚本执行，没有新建源文件。
