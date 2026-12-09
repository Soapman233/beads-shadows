# 架构与验证

Vue 和 FastAPI 通过同源地址提供服务。多用户模式将项目、色卡、制作与操作记录写入 MySQL，Web Worker 负责浏览器内采样与量化。私有 PNG 通过带身份校验的资产接口读取。协作使用 WebSocket 同步有序操作，图片重绘由后台消费持久任务。[启动与维护](mysql-platform.md)

## 数据流

上传 JPG/PNG → 后端校正 EXIF 方向并将长边缩至1536以内 → 返回原色工作图 → 整图 alpha 掩码或分割掩码 → 前景裁剪与网格采样 → 色卡子集优化及映射 → 编辑 / 用量统计 → JSON 或 PNG。

选区绿色覆盖只在显示画布上绘制，取色始终使用原色图像。网格空格为 null，不计豆；白色是有效颜色，不会自动删除。

## 模块

- `backend/app.py`：20MB / 20MP 输入限制、工作图、有界多图状态、GrabCut / 可选 SAM、串行分割、静态前端服务。API 包括 GET `/api/health`、POST `/api/images`、POST `/api/segment`。
- `frontend/src/engine.ts`：采样、离散色库优化、豆数统计、少量颜色合并和全局换色预览。生成不默认使用抖动。
- `color.ts`：sRGB → Oklab 与距离计算。色相权重4会在色相与明暗/色度之间产生取舍，不应将单一指标下降视为全面改善。
- `project.ts`：v2 项目校验和旧 v1 网格兼容。项目保存源图、掩码、色表、逐格色号与设置；打开时恢复网格，不自动重新生成。
- `storage.ts`：IndexedDB 多项目目录与原子资源事务，按浏览器 origin 隔离。
- `ColorReplace.vue`：源色与目标色选择、整色替换对照；应用才创建编辑历史。锁定源色不可替换。

## 保护与边界

异步分割通过 imageId / revision 防止过期结果覆盖新选区。手工修改被新方案覆盖前需确认。预览不修改已确认图纸。撤销/重做最多20步，刷新后不恢复历史。

参考色卡全局替换同时校验来源 URL 和色号/HEX，避免演示色卡同名编号混用。换色保持网格、空格位置与总豆数，目标色已存在时实际色数会下降。锁色作用于合并和整色替换，不阻止用户单格绘制。

## 发布验证

源码发布前运行前端合成数据测试、TypeScript检查与Vite构建；基础后端通过隔离CPU模式的健康检查、上传与分割验证。公开目录不包括原用户图、草稿JSON、截图、实验输出、模型、虚拟环境或个人路径。

尚无轻薄本实机基准、实体拼豆校色结果或新手用户实验。照片与插画样本实验不能推导所有图像的质量。毕设后续可补充可用性实验、客观指标与实物对照。

## 毕设分支更新
```mermaid
flowchart LR
    A[图片导入] --> B[ICC与透明规范化]
    B --> C[imageId有界存储]
    C --> D[GrabCut或SAM]
    D --> E[掩码修补]
    E --> F[Worker取样与限色]
    F --> G[图纸编辑]
    G --> H[多项目与JSON备份]
    G --> I[PNG材料CSV分块打印]
```
多图存储更新替代上文旧版单图生命周期描述，详见api.md；IndexedDB升级为2并保留旧draft。前端GridEditor/ProjectList/PrintView与useGeneration拆分新增交互。v4默认保留，交换优化仅为候选。


## 创作工作台与制作记录

工作台、项目档案和在线平台共用 WorkspaceNav。原创模板以整数格和 MARD 色号定义；预览画布与可编辑图纸使用同一份单元格数据。首页另提供精选作品成品效果与图纸分色切换。使用模板时新建项目 ID，写入独立源图、透明掩码和网格。后续可以直接编辑，也可以从这个源图重新执行 Worker 生成流程。

编辑器把一次拖动、一次连通填充或一次镜像作为一个历史步骤。填充检查四邻域和当前选区边界，避开对角串色。编辑状态交给原有项目保存队列，IndexedDB 按预期版本写入，冲突时可保存副本。

游客及本机草稿按项目 ID 和图纸摘要在 IndexedDB 中保存逐颗标记。摘要包括宽高、逐格色号和色表。已同步的账号项目按云项目版本持久化操作队列，每个设备依次编号。服务端验证图纸摘要、账号所有权和格子有效性，按项目锁定写入版本对应的完成格及设备序号。同一设备重试已接收的序号时读取最新结果。客户端保留尚未确认的本机操作，重新联网或返回制作面板后同步；前台每 15 秒刷新一次其他设备的进度。分块视图和筛选不改变逐颗记录。账号“制作记录”可以另行建立多份分板任务。

```mermaid
flowchart LR
    A[导入图片] --> B[规范化与掩码]
    B --> C[Worker 生成方案]
    C --> E[编辑图纸]
    D[原创模板] --> E
    E --> F[本机项目与版本检查]
    E --> G[逐颗制作与本机进度]
    G --> K[账号版本的逐颗进度]
    E --> H[PNG / CSV / 打印]
    F --> I[账号手动同步]
    I --> J[云版本与分板记录]
```

## 展示首页与交互设计

首页把一幅可制作的作品放到首屏。锦鲤的成品效果图以原创网格为形状参考，经图像生成后压缩为 WebP。切换到“色号图纸”时，Canvas 直接绘制项目的 cells；每个色号的用量、总豆数和打开编辑的工程来自同一份模板。设计参考与实际采用的处理如下。

| 参考案例 | 豆影中的处理 |
| --- | --- |
| [MotionSites · Open Folio](https://motionsites.org/zh/prompts/openfolio-3d-profile-card-ring-landing) | 让大标题、纸色背景和带阴影的手作物件形成主次。 |
| [Showreel · Mubien Brands Reel](https://showreel.design/videos/mubien-brands-reel-2026/) | 首屏只呈现一件精选作品，其他模板在下一段按题材展开。 |
| [Aceternity UI · Compare](https://ui.aceternity.com/components/compare) | 在同一画框对照成品效果和色号图纸，以按钮兼顾触屏和键盘。 |
| [Uiverse · cssbuttons-io](https://uiverse.io/cssbuttons-io/calm-tiger-42) | 上传和浏览按钮用短距离位移与阴影区分悬停、按下和静止。 |
| [React Bits · Pixel Transition](https://www.reactbits.dev/animations/pixel-transition) | 切换视图时，以拼豆形态的方格短暂揭开新画面。 |
| [Anime.js · stagger](https://animejs.com/documentation/utilities/stagger/) | 让两行标题及转场方格按相邻位置错峰出现。 |

交互使用 Vue、CSS 和 Canvas 实现。系统开启“减少动态”时直接显示最终状态。模板可以完全通过键盘打开；同源的新标签页默认进入首页，可继续上次项目，编辑标签刷新则恢复原图纸。生产构建为主视觉生成带内容哈希的文件名，服务端返回 image/webp，Service Worker 随公共应用资源缓存该图。
