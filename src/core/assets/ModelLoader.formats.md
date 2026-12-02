# ModelLoader：第一阶段自包含模型格式

## API（不变更公共 HouseState 契约）

```ts
export type ModelFormat = 'glb' | 'obj' | 'fbx';
interface LoadedModel {
  root: THREE.Group;
  animations: THREE.AnimationClip[];
  dispose(): void;
}
class ModelLoader {
  parseModel(data: ArrayBuffer, format: ModelFormat): Promise<LoadedModel>;
  parseGlb(data: ArrayBuffer, resourceBase?: string): Promise<LoadedModel>;
  loadUrl(url: string, signal?: AbortSignal, format?: ModelFormat): Promise<LoadedModel>;
  dispose(): void;
}
```

- 保留旧 `parseGlb` 和 `loadUrl(url, signal?)` 签名调用。`resourceBase` 保留兼容，但不开放外部依赖。
- URL 模式根据 **URL.pathname** 扩展名推断格式，忽略 query/hash，扩展名大小写不敏感。没有支持的扩展名（例如下载 API、blob URL）必须传第三参。显式第三参覆盖扩展名。
- TypeScript 格式联合仅接受小写；运行时也兼容来自外部输入的大写格式字符串，但调用方仍应先收窄类型。
- 返回的根统一为 Group；保留 GLB/FBX 动画；OBJ 无动画。
- 空数据、格式不匹配、空模型及非法/非有限几何坐标 reject。失败不返回“成功但不可渲染”的空 Group。

## 自包含资源边界

- **GLB**：保留 GLB2 容器检查与本地 Draco 解码器。只允许内嵌 BIN/data URI；拒绝外部 buffers/images。不新增 KTX2/Meshopt 支持。
- **OBJ**：UTF-8 文本，使用 Three OBJLoader。支持无材质白模、面/线/点及文件内顶点颜色。**出现 `mtllib` 或 `usemtl` 就明确拒绝**（包括缺失 MTL 的 usemtl），不忽略也不假装材质完整。导出时删除材质引用，或者改用自包含 GLB/FBX。本阶段不提供“忽略材质”模式，所以不增加 UI warnings 字段。
- **FBX**：使用 Three FBXLoader，支持其 FBX7.x ASCII/binary 模型与动画。纹理必须嵌入；每个 Texture 声明必须实际加载嵌入图片，否则拒绝（包括 FBXLoader 的 placeholder 回退）。外部图片路径和来自文件的外部 blob URL 在触发 ImageLoader/网络之前拒绝；URL 模式也不自动加载同目录依赖。
- FBX 嵌入图片必须能被当前浏览器原生解码。未知类型、TGA/TIFF 等浏览器不支持的图片会明确失败，不降级为未完成材质。SSR 可解析无纹理模型，但没有 DOM 图片解码能力时，嵌入图片也会明确 reject。
- 等待全部 FBX 图片完成且 LoadingManager 未报告错误才 resolve；同步 ImageLoader 异常、异步解码/manager 错误均被观察。没有未处理的内部拒绝。

## 生命周期

- 返回后的 LoadedModel 由调用者独占并负责 dispose；不能和外部模型共享 GPU 资源。在同一模型内共享几何/材质/纹理可去重释放。
- `LoadedModel.dispose()` 和 `ModelLoader.dispose()` 都幂等。后者中止 fetch、拒绝正在解析的请求，但不销毁已交付给调用者的模型。
- 所有格式共用取消竞争处理：底层不可中断的解析/图片加载若晚到，结果仍会被观察并销毁，包括额外 GLB scenes 和未连接的 FBX 纹理。URL 模式的 AbortSignal 在解析期间也有效。
- Three r187 二进制 FBX 解析会同步为 Video 创建 blob URL（包括未连接 Video）。适配器只在同步 `FBXLoader.parse` 调用期间捕获 `URL.createObjectURL`，无 await，并在 finally 恢复；图片完成后撤销本次所有 URL。升级 Three 后须重测此内部行为。

## 自动验证范围

运行：`node --test src/core/tests/core.test.mjs src/core/tests/camera.test.mjs src/core/tests/formats.test.mjs`。

格式测试用现有 Vite SSR 内存转译 TypeScript，middlewareMode、`ws:false`、`hmr:false`，不启动 HTTP 服务、不装依赖。测试文件内现场生成原创 ASCII FBX7.4 / binary FBX7.4 三角形与内嵌 Video；**真正经过 FBXLoader 解析**，不使用第三方模型或 public 资产。异步图片成功/失败、纹理资源、取消竞争使用 ImageLoader 测试替身；这不等同于浏览器真实纹理解码或真实房屋/Mixamo 资产验收。
