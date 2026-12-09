# 豆影 · Bead Studio

把一张照片变成能照着拼的豆板图纸。选好主体和色卡，就能看到每颗豆的位置、每种颜色的用量，以及眼前这张图能否连成一件。

**[快速开始](#快速开始)**　·　[使用手册](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/user-guide.md)　·　[完整版源码](https://github.com/Soapman233/beads-shadows/tree/iteration-reliability-quality)　·　[答辩演示](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/defense/demo-script.md)

![豆影工作台，丹游锦鲤的拼豆成品与 56 × 48 格模板](docs/images/studio-home.webp)

## 从一张照片开始

下面这张猫咪照片按「推荐」方案生成了 **48 × 32 格、1,536 颗、12 色**的预览。生成前可以放大看眼睛和胡须，切到色号图高亮某一种豆，也可以换成 32 或 64 格，比较细节与用量。

![同一张猫咪照片的原图与逐颗拼豆预览](docs/images/photo-preview.webp)

| 制作时想知道什么 | 在豆影里怎么做 |
| --- | --- |
| 哪些细节能留下？ | 整图导入或框选主体，随时切换成品与色号视图。选中喜欢的方案，直接进入编辑器，用画笔、填充或局部换色调整。 |
| 做成挂件会分成几块？ | 打开「单件连通检查」，定位仅在对角接触或完全分离的区域。补上连接格，部件数会立即更新。 |
| 桌上的豆够用吗？ | 逐色查看颗数和备料余量。登录并选择对应库存色卡后，可核对缺额，对比替色前后的图案，再决定是否采用。 |
| 拼到一半怎么继续？ | 按板块或色号逐颗勾选。游客在本机续作。登录后，同一云项目版本可在电脑与手机间同步勾选和撤销。 |
| 想带去工作室怎么交付？ | 导出带坐标的图纸 PNG、材料 CSV 或可编辑的项目 JSON。大图可分块打印，或从打印对话框保存 PDF。 |

## 快速开始

本页展示的版本位于 [`iteration-reliability-quality`](https://github.com/Soapman233/beads-shadows/tree/iteration-reliability-quality) 分支。默认分支的基础版用法可查阅[随附手册](docs/user-guide.md)。

准备 **Node.js 22、Python 3.11 或 3.12**。在 Windows PowerShell 中执行以下命令。

```powershell
git clone --branch iteration-reliability-quality https://github.com/Soapman233/beads-shadows.git
cd beads-shadows
.\scripts\install.ps1
.\scripts\start.ps1 -Cpu
```

终端显示 `Ready` 后打开 `http://127.0.0.1:8765/`，上传一张 JPG 或 PNG，或点击「使用模板」体验锦鲤图纸。默认模式使用 CPU 和 OpenCV GrabCut，可完成本地制图、保存与导出。启用账号、库存或跨设备续拼时，再配置 MySQL。macOS 和 Linux 的启动命令见[部署手册](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/deployment.md)。

## 工程与毕业设计

[![完整版持续集成](https://github.com/Soapman233/beads-shadows/actions/workflows/check.yml/badge.svg?branch=iteration-reliability-quality)](https://github.com/Soapman233/beads-shadows/actions/workflows/check.yml?query=branch%3Aiteration-reliability-quality)

| 想了解 | 从这里读 |
| --- | --- |
| 图片如何变成真实色号 | Vue 3 与 TypeScript 管理交互，Web Worker 完成网格采样、限色和配色，Canvas 负责预览与编辑。[算法说明](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/algorithms.md) · [配色实验](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/experiments.md) |
| 本地与账号数据如何协作 | FastAPI 处理图片与平台请求，IndexedDB 保存本机草稿和离线操作，MySQL 保存云项目与材料数据。[系统架构](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/architecture.md) · [数据模型](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/data-model.md) |
| 如何验证它能用 | 测试覆盖真实浏览器上传、图纸逐格核对、库存替色和双端离线续拼。另备有 85 颗小橘子的实物样张与现场核对单。[测试记录](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/testing.md) · [实物验证包生成说明](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/human-validation.md) |
| 如何准备答辩 | 从需求追踪到功能演示，再查阅论文中的实验方法与局限。[需求与验收](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/docs/requirements.md) · [演示脚本](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/defense/demo-script.md) · [论文初稿](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/thesis/draft.md) |

## 许可与素材

代码采用 [MIT 许可](LICENSE)。Perler、Hama、Artkal、MARD 色卡使用有来源标注的屏幕参考值，备料时请按品牌、系列和实物色号核对。猫咪示例使用 Stefan van der Walt 的 CC0 照片 *Chelsea*。[色卡来源](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/frontend/src/palettes/PIXEL-SOURCES.md) · [示例照片来源](https://github.com/Soapman233/beads-shadows/blob/iteration-reliability-quality/examples/dataset/SOURCES.md) · [第三方说明](THIRD_PARTY_NOTICES.md)
