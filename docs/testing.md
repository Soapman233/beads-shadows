# 验证记录

## 制作流程回归

GitHub Actions 在推送和拉取请求时构建生产前端，以独立 FastAPI 服务运行工作台浏览器回归。单件连通回归使用两份小橘子样张，核对导入、补桥、撤销以及修补后导出的每一格。独立 MySQL 8.4 作业从空库迁移到最新版本，运行账号、业务与多浏览器制作进度测试。

本机运行工作台回归使用 `npm --prefix frontend run test:studio -- http://127.0.0.1:8784`。要运行账号浏览器回归，先构建前端并安装 Playwright Chromium，将 `BEAD_BROWSER_TEST` 设为 `1`，再按多用户测试手册在隔离的 `beads_platform_test` 数据库执行 `mysql_platform_test.py`。测试会创建自己的临时用户和项目。

2026-12-09 在本机完成生产构建，54 项前端单元测试、7 项 CPU 后端测试和 16 项 MySQL 集成测试通过。游客浏览器回归在关闭账号平台的独立服务上通过。账号回归分别核对了替色前后全部 2304 格，以及两个独立 Chromium 会话断线、撤销、重连后相同的 25 个完成位置。实体制作和匿名参与者记录保留在现场验证环节。

## 2026-12-08 服务与多用户业务复验

在 Windows 上新建项目内 Python 3.12.9 虚拟环境，按 `backend/requirements.txt` 安装并通过 `pip check`。MySQL 8.4.8 的独立本机测试库已迁至 `20261124_structure_lease`。测试使用合成图纸与临时账号。

| 范围 | 本次执行结果 |
| --- | --- |
| 图像和服务生命周期 | 7/7 通过。覆盖真实 GrabCut、透明度与 ICC 处理、图像缓存、上传并发和就绪状态。在一张图片解码占用工作线程时，事件循环可继续处理任务，后一张上传会等候解码名额再读入内存。 |
| AI 接口契约 | 3/3 通过。关闭、同意、返回图片数量及来源校验使用本地替身。 |
| MySQL 业务闭环 | 13/13 通过。四种豆板尺寸经云端版本保存与读回一致，七种无效输入均返回 422 且保留当前版本，旧版缺省豆板配置恢复成功。通过真实 HTTP 和 WebSocket 验证版本冲突、结构租约、私有资产、并发库存、制作发布、协作、模拟订单、账号恢复与会话隔离。每次 HTTP 服务启动均检查数据库迁移就绪。 |
| 服务启动 | `scripts/start.ps1 -Cpu -Port 8784` 使用演示库自动构建并启动，`/`、`/api/auth/me`、`/api/ready` 均返回 200。游客模式预检输出 `disabled`，指向不可连接的数据库时预检报告 `unavailable` 并以非零退出。 |
| 真实 SAM 2.1 Tiny | 单独复用本机模型环境与已有权重，执行 `tests/check_real_sam.py`。CPU 下 A→A→B→A 的 A 掩码逐像素一致，第二次 A 编码耗时为零。演示服务使用 GrabCut。 |

**复现命令**（从仓库根目录运行）

```powershell
$beadPython = (Resolve-Path backend/.venv/Scripts/python.exe).Path
& $beadPython -m unittest discover -s tests -p backend_test.py
& $beadPython -m unittest discover -s tests -p ai_images_test.py
```

集成测试会写入合成业务数据，需要单独的本地 `beads_platform_test` 数据库。设置 `BEAD_DATABASE_URL` 为该测试库连接串后运行：

```powershell
Push-Location backend
try {
    & $beadPython -m alembic upgrade head
    if ($LASTEXITCODE) { throw '测试库迁移失败' }
} finally { Pop-Location }
& $beadPython -m unittest discover -s tests -p mysql_platform_test.py -v
```

真实支付、真实云端生成计费、SMTP 投递与多机吞吐不在本轮测试范围。更多验收项目及历史记录见 [全功能测试](full-platform-testing.md)。

## 上一轮历史基线（2026-11-16）
- 前端21项逻辑测试通过；含CIEDE2000作者已知值、导出覆盖和预算交换不变量。
- 后端原3项主代理通过，新增A→A→B→A替身与真实GrabCut上传/错误检查由T隔离运行通过。合计5项；SAM替身不代表模型质量。
- TypeScript及Vite生产构建通过，Worker单独产物生成。
- 独立localhost:8766浏览器：原创透明几何图导入、整图、Worker生成、64×64方案3752豆12色；125%缩放、擦除一个格变3751、一次撤销恢复3752；CSV下载、打印总览9块及行列范围；项目复制、刷新恢复、新建、明确命名、回收站恢复、重新打开均实际检查。
- 错误v99项目导入显示错误，现图纸及3752豆保持；私有角色图正式工程回归详见实验说明。
- 未用GUI实际拖动完整长笔画、系统打印机输出、真实存储配额耗尽、旧origin IndexedDB迁移和Worker取消压力测试；对应代码及定向审查存在，但不写为完整端到端通过。正式提交前建议本人按用户手册补验。
- 无主动哈希、截图像素比较；没有更改原8765服务或其草稿。
- CI配置已升级后端功能测试，graduation-complete分支远端CI已通过：https://github.com/Soapman233/beads-shadows/actions/runs/43817087285 。main同步后的检查见GitHub Actions最新记录。

最终后端整套5项在隔离CPU环境一次运行通过（0.387秒）；前端21项一次通过，构建通过。旧草稿复制迁移、资源隔离和失败写入保护由fake-indexeddb测试覆盖，不把它等同于用户旧origin实机迁移。

## 2026-11-17 本轮实际验证（替代相应历史缺口）

- 前端最终28项测试，新增原子迁移/快照/配额回滚/丢资源拒绝/资源写入计数、矩形预算、约束、CSV有限余量。后端5项CPU通过；生产构建通过。
- 独立127.0.0.1:8767浏览器，原创几何图64×64、3752豆12色。100%连续擦21格→3731，一次撤销恢复；25%擦49格→3703，200%容器滚动后擦11格→3741，均可单次撤销。
- 矩形10格C24→H3，范围明确为选区，预览/应用/撤销3752豆和12色保持；选区外不变另有数组断言。
- 下载/导入后A、复制B、导入C三个身份独立，刷新恢复C。错误v99/坏PNG分别显示错误并保留3752豆。
- 掩码擦除/撤销导出三个JSON，直接断言source字符串未变化、mask确实变化、撤销后mask完全恢复；不使用哈希。
- NASA人像64格K32自定义生成实际开始→取消→再生成；无取消红色错误，切换回几何图并刷新仍3752豆，无旧结果污染。不声称覆盖所有时序。
- 一次仅限测试origin的IDB put配额异常注入，回调自恢复原方法。界面显示“保存失败，请下载项目备份”，下载JSON含3751豆的内存修改及source/mask；撤销后自动保存恢复。不是耗尽用户磁盘。fake-IDB事务整体回滚另有测试。
- 正常导出的CSV解析总3752豆、12色，PNG1980×2168，Pillow检查无额外metadata。打印冻结快照的实际PDF10页A4，Poppler渲染首/末页，末块59–64行/列，黑白符号/空格清楚、无空白尾页。PDF使用浏览器printToPDF导出，实体打印机未验。工程外output保留PDF和代表页。
- 一键启动在独立8778用既有Python环境实际启动，health报告GrabCut/CPU；未重复联网安装。原8765/8766没有停止或清理。
- 18份公开输入+私有角色的五组实验实际完成，见iteration-experiments；用户图ROI退化，保持默认。默认服务未配置旧SAM模型路径，5项后端含替身，不能代替真实模型A/B/A验收。
- 仍缺：真实旧origin升级、多指/高DPI全矩阵、真人参与者、轻薄本、实体拼豆与学校格式；更多彩色插画也不足。没有主动哈希，没有推送本轮。

真实SAM补验：复用旧工程已安装156MB权重和源码，正式后端CPU及CUDA A→A→B→A均通过，初始/缓存/返回A掩码直接数组一致。CPU线程4，A编码991.23ms，缓存A0ms，B879.16ms，返回A885.63ms；本机数据不能替代轻薄本，且这不是浏览器SAM全流程。按需脚本tests/check_real_sam.py独立于默认5项CPU测试。CSV现额外包含项目名/网格/总豆数/实际色数元数据，不改变逐色数量。

## 2026-11-17 后续定向复核

独立发现的Worker代理传输、存储快照和约束草稿同步问题已修复。当前前端29/29通过，构建通过；新增generation.test.ts验证Vue响应式约束的原生消息克隆边界，storage.test.ts原用例扩充ID/box调用时快照。界面验收、来源及限制见 [PixelBeads参考研究](pixel-beads-reference.md)。无后端改动，本次没有重复SAM/后端测试或主动哈希核验。


## 创作工作台浏览器回归

2026-12-09 在 Windows 上完成生产构建与 45 项前端测试。真实 Chromium 使用本机完整平台完成下述流程，另以 Chrome 检查桌面与手机宽度下的工作台、项目档案、编辑及制作界面。

运行生产构建并启动工作台后，在 `frontend` 目录运行以下命令。已有 Chromium 安装的机器可用环境变量 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定浏览器。

```powershell
npx.cmd playwright install chromium
npm.cmd run test:studio -- http://127.0.0.1:8784
```

套件使用临时浏览器上下文。首页用例核对锦鲤色号高亮、筛选、与实际图纸一致的用量和跨标签续作，然后用“落日山径”验证保存和恢复单格制作进度，然后核对项目 JSON 的宽度及格数、PNG 文件头、材料 CSV 的色号，并打开打印视图。接下来复制项目、移入回收站并恢复，最后上传仓库几何图，通过真实服务和 Worker 生成三个方案；再选择 29 × 29 单板和 8 色上限，核对导出的网格尺寸与色数。在 390px 宽度切换大分块并检查页面溢出。改变分块大小或筛选视图应保留已有标记。最后切断浏览器网络，刷新首页并确认封面可以解码、精选模板可以在本机编辑。

`npm.cmd test` 中的 `studio.test.ts` 单独验证每份模板可按项目规范解析，以及同项目跨标签事务、不同账号/项目/图纸间的制作进度隔离。
