# 豆影 · Bead Studio

豆影是一套把图片转为拼豆图纸、再辅助实际摆豆的设计工具。游客可以完成制图、精修、备料与本机续作。启用 MySQL 后，可以通过账号管理云项目版本、库存、分板制作、图纸发布与协作。

## 运行

本工作区的完整演示使用 [本机工作台](http://127.0.0.1:8784/)。需要恢复演示服务时，请使用已有演示数据库与资产目录。[重启本机演示](docs/deployment.md#本工作区的答辩演示)

首次安装需要 Node.js 22 和 Python 3.11 或 3.12。在仓库根目录打开 PowerShell，执行：

```powershell
.\scripts\install.ps1
.\scripts\start.ps1 -Cpu
```

看到 `Ready` 后打开 [默认工作台](http://127.0.0.1:8765/)。默认安装使用 OpenCV GrabCut，浏览器通过同源 FastAPI 服务加载生产构建。开发前端时可另开终端执行 `npm.cmd --prefix frontend run dev`。MySQL 迁移、可选 SAM 权重和其他系统的启动方法见[部署手册](docs/deployment.md)。

## 从图纸到成品

| 任务 | 操作与结果 |
| --- | --- |
| 开始创作 | 在首页拖入 JPG 或 PNG，或从原创模板开始。精选锦鲤支持成品效果与逐格图纸切换，点击色号可核对用量。每次从模板开始都会建立独立项目。 |
| 提取与生成 | 导入图片即能查看拼豆成品效果，切换三个精细度或查看逐格配色与每色用量。框选主体、画笔修补和更换色卡都会刷新预览。点「使用当前方案」直接进入编辑，或点「比较三个方案」比较用量与成品尺寸，也可按 29 × 29 单板、横拼、竖拼或四板自动适配。 |
| 精修图纸 | 使用画笔、橡皮、吸色、连通区域填充、局部选区与翻转。撤销与重做按一次完整编辑记录。 |
| 核对能否制作 | 预览与编辑页可按上下左右共边检查单件连通性，定位分离部件。预览中可按色核对用量，登录并选用对应数据库色卡后可计算缺额、比较库存足够的替代色并直接采用。 |
| 实际制作 | 打开“逐颗制作”，按色号或 16、29、32 格分块摆豆。登录后在电脑与手机打开同一云项目版本，两端可接续逐颗勾选和撤销。 |
| 备料与交付 | 导出用量 CSV、带坐标的 PNG 或项目 JSON。打印可选板块大小，浏览器打印对话框可另存 PDF。 |
| 管理作品 | 项目档案支持搜索、重命名、复制、回收与恢复。账号模式另有云版本、材料差额、制作记录、图库和协作空间。 |

浏览器草稿与游客逐颗进度按站点地址隔离。项目 JSON 包含图纸、源图和掩码。对于已同步的账号项目，逐颗制作支持离线勾选，联网后打开同版本的制作面板即可同步。账号“制作记录”另行保存分板完成情况。[用户手册](docs/user-guide.md)

## 工程与验证

Vue 3 和 TypeScript 管理交互、Canvas 编辑与打印预览。Web Worker 负责采样与限色。FastAPI 负责图片规范化、分割与平台 API。IndexedDB 保存本机项目，MySQL 保存账号与业务关系，Alembic 管理迁移。后端就绪检查会核对数据库连通性和迁移版本。[架构与数据流](docs/architecture.md) · [数据模型](docs/data-model.md) · [访问权限](docs/platform-access-matrix.md)

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
```

真实浏览器回归需要启动工作台并安装 Playwright Chromium。下面的命令在仓库根目录执行：

```powershell
Push-Location frontend
npx.cmd playwright install chromium
npm.cmd run test:studio -- http://127.0.0.1:8784
Pop-Location
```

浏览器测试会在独立临时用户目录中完成图片上传、方案生成、模板编辑入口、制作进度恢复、项目回收和导出。后端 CPU、AI 契约和独立 MySQL 集成套件的运行方式见[测试手册](docs/testing.md)。

## 毕业设计材料

- 以商业拼豆工具的照片制图、限色精修与逐颗标记流程作为交互参照。本项目的模板、工作台与编码实现独立制作。[Perlypop 功能说明](https://perlypop.com/features/)
- 从用户任务追踪到模块与验证用例。[需求与验收](docs/requirements.md) · [答辩演示脚本](defense/demo-script.md)
- 量化方法、数据来源、成功与退化案例均可复查。屏幕颜色和尺寸估算仍需结合实体豆与豆板核对。[配色实验](docs/experiments.md) · [K-Means 对照](docs/kmeans-lab-comparison.md) · [人工验证记录](docs/human-validation.md)
- 论文初稿、答辩提纲与平台验收索引供整理提交材料使用。[论文初稿](thesis/draft.md) · [答辩提纲](defense/outline.md) · [平台验收](docs/full-platform-acceptance.md)

## 代码与数据来源

项目代码采用 MIT 许可。Perler、Hama、Artkal 和 MARD 的屏幕参考值保留独立来源及授权说明；旧版 MARD 220 色表用于兼容历史项目。外部重绘、邮件和真实支付需单独配置。本机演示采用模拟支付与模拟重绘。[代码许可](LICENSE) · [第三方说明](THIRD_PARTY_NOTICES.md) · [色卡来源](frontend/src/palettes/PIXEL-SOURCES.md)
