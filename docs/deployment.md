# 部署与运行

## Windows 首次安装

推荐使用 Python 3.12 和 Node.js 22 LTS。在仓库根目录执行：

```powershell
.\scripts\install.ps1
.\scripts\start.ps1 -Cpu
```

安装脚本在 `backend/.venv` 安装后端依赖，按前端锁文件安装 npm 依赖并构建页面。首次安装需要网络。日常启动复用已有环境，前端源码或构建配置晚于构建记录时会重新构建。终端出现 `Ready` 后，打开 [本地工作台](http://127.0.0.1:8765/)；指定 `-Port` 时使用终端显示的地址。

默认游客模式可上传图片、分割、生成图纸，在浏览器中编辑、保存和导出。不同端口的浏览器草稿独立，切换演示端口前可导出项目 JSON。

## 多用户平台

准备 MySQL 8、专用数据库和账号，在当前终端配置 `BEAD_DATABASE_URL`。连接串格式为 `mysql+pymysql://账号:编码后的密码@127.0.0.1:端口/数据库名`。将 `BEAD_ASSET_DIR` 指向随该数据库备份的持久化私有图片目录。配置示例见 [.env.example](../.env.example)，脚本从进程环境读取配置。

在设置好连接串的同一终端执行：

```powershell
$beadPython = (Resolve-Path backend/.venv/Scripts/python.exe).Path
Push-Location backend
try {
    & $beadPython -m alembic upgrade head
    if ($LASTEXITCODE) { throw '数据库迁移失败' }
    & $beadPython -m alembic current
} finally { Pop-Location }
.\scripts\start.ps1 -Cpu -Port 8784
```

终端显示 `Database: ready` 后，可在平台注册账号并保存云端项目。在 `backend` 目录执行 `python -m platform_api.create_admin 管理员用户名` 可用交互式口令创建管理员，需使用同一虚拟环境。模拟商城、模拟重绘、SMTP 和可选外部服务按需配置。[MySQL 平台手册](mysql-platform.md)

### 本工作区的答辩演示

本机原有的演示数据库位于仓库同级的 `tmp/beads-full-platform-mysql`，使用独立的回环端口 13306。以下命令可从本仓库根目录恢复本次演示环境，前提是原数据目录、本机连接配置和 MySQL 8.4 仍在。演示账号的云端作品和资产随该数据库和项目下的 `tmp/private-assets` 保存。

```powershell
$demoRoot = (Resolve-Path '../tmp/beads-full-platform-mysql').Path
if (-not (Get-NetTCPConnection -LocalPort 13306 -State Listen -ErrorAction SilentlyContinue)) {
    $mysqlExe = Join-Path $env:ProgramFiles 'MySQL/MySQL Server 8.4/bin/mysqld.exe'
    $dataDir = (Resolve-Path (Join-Path $demoRoot 'data')).Path
    $mysqlProcess = Start-Process $mysqlExe -WindowStyle Hidden -PassThru -ArgumentList @(
        '--no-defaults', ('--datadir="' + $dataDir + '"'), '--bind-address=127.0.0.1',
        '--port=13306', '--mysqlx=OFF', '--log-error=workbench-run.err'
    )
    $deadline = [DateTime]::UtcNow.AddSeconds(30)
    while (-not (Get-NetTCPConnection -LocalPort 13306 -State Listen -ErrorAction SilentlyContinue)) {
        if ($mysqlProcess.HasExited -or [DateTime]::UtcNow -gt $deadline) { throw '演示数据库启动失败，请检查 workbench-run.err' }
        Start-Sleep -Milliseconds 500
    }
}
$env:BEAD_DATABASE_URL = (Get-Content (Join-Path $demoRoot 'connection.json') -Raw | ConvertFrom-Json).dev
$env:BEAD_MOCK_PAYMENTS = '1'
$env:BEAD_AI_SIMULATION = '1'
$env:BEAD_AI_ENABLED = '0'
$env:BEAD_AI_PLATFORM_LIVE = '0'
.\scripts\start.ps1 -Cpu -Port 8784
```

浏览器打开 [本机答辩工作台](http://127.0.0.1:8784/)。上述命令启动的数据库和工作台分别运行，退出工作台后数据库继续提供本地连接。

## 检查与排障

```powershell
.\scripts\start.ps1 -Port 8778 -CheckOnly
.\scripts\start.ps1 -Port 8778 -Cpu -Build
```

`-CheckOnly` 检查后端依赖、数据库迁移状态、前端构建条件和端口占用。`-Build` 强制重建。端口已占用时换用其他 `-Port`。已有 Python 环境可通过 `-PythonPath` 指定。

| 观测点 | 含义与处理 |
| --- | --- |
| `GET /api/health` | 查看服务身份、前端构建、分割模式和设备。 |
| `GET /api/ready` 返回 200 | `database=disabled` 表示游客模式就绪；`ready` 表示平台数据库可连接且 Alembic 版本与服务一致。 |
| `/api/ready` 返回 503，或启动预检失败 | `invalid_configuration` 时核对连接串格式，`unavailable` 时检查 MySQL 服务、授权与网络，`migration_required` 时先备份业务库，再按上节运行迁移。 |

启动器只绑定回环地址。日志路径由终端给出，按 Ctrl+C 正常退出时会释放本次启动的服务进程。部署 HTTPS 时配置 `BEAD_COOKIE_SECURE=1`，反向代理与前端保持同源。

## 分割模型与其他系统

`-Cpu` 使用 OpenCV GrabCut，适用于无模型的答辩设备。使用 SAM 2.1 Tiny 时可指定已有的源码和权重，实际模式和设备由 `/api/health` 返回：

```powershell
$env:SAM2_SOURCE = 'D:\models\sam2'
$env:SAM2_CHECKPOINT = 'D:\models\sam2.1_hiera_tiny.pt'
.\scripts\start.ps1
```

macOS / Linux 可通过 `python3 -m venv backend/.venv` 建环境，使用 `backend/.venv/bin/python -m pip install -r backend/requirements.txt` 安装依赖，在 `frontend` 下运行 `npm ci`、`npm run build`。最后从仓库根目录运行 `backend/.venv/bin/python -m uvicorn app:app --app-dir backend --host 127.0.0.1 --port 8765`。本轮实测环境为 Windows。
