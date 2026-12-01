[English](README.md) | 简体中文

## 📌️ 多平台自动签到

GitHub Actions 每天计划在北京时间 **08:00** 运行。平台和账号均已启用时才会执行签到。结果可在 Actions 摘要中查看。

## ⚙️ 配置 Actions 签到

1. 在 [账号配置](config/platforms.json) 中找到目标平台，在 `accounts` 添加账号 `id`，并将平台和账号的 `enabled` 都设为 `true`。平台和账号 ID 使用小写英文字母或数字。
2. 在仓库 **Settings → Secrets and variables → Actions** 添加 `CHECKIN_<平台ID>_<账号ID>`，名称转为大写。例如平台 `example`、账号 `main` 对应 `CHECKIN_EXAMPLE_MAIN`。当前适配器使用包含 `email` 和 `password` 的 JSON 凭据。
3. 如需通知，在同一页面添加 [签到工作流](.github/workflows/checkin.yml) 的 `report` 作业所引用的通知 Secret。每轮发送一条汇总。

## ️🚀 手动运行或补跑

打开 **Actions → 每日签到 → Run workflow**，选择默认分支。

| 填写方式 | 运行范围 |
| --- | --- |
| 两项留空 | 所有已启用的账号 |
| 只填 `platform` | 该平台下已启用的账号 |
| 同时填 `platform` 和 `account` | 指定平台下已启用的账号 |

运行结束后，可按 `平台ID/账号ID` 在摘要中定位结果。失败时可单独补跑该账号。

## 💻 本地运行签到

在仓库中创建 `config/credentials/local.json`，按平台 ID 和账号 ID 填写 `account` 和 `password`。平台 ID 对应 `src/platforms/` 下的适配器，账号 ID 可自行命名。本地签到只读取这份文件，Git 会忽略它。

```json
{
  "<平台ID>": {
    "<账号ID>": { "account": "example_account", "password": "example_password" }
  }
}
```

| 命令 | 运行范围 |
| --- | --- |
| `bun run checkin:local` | 本地凭据文件中的所有账号 |
| `bun run checkin:local <平台ID>` | 本地凭据文件中指定平台下的所有账号 |
| `bun run checkin:local <平台ID> <账号ID>` | 指定平台和账号 |

命令会汇总每个账号的结果。有账号失败或没有匹配的本地凭据时，返回非零退出码。

## 🧩 接入新平台

在 `src/platforms/<平台ID>/index.ts` 具名导出 `checkIn` 函数。它接收账号凭据，返回 `Promise<CheckInResult>`，类型定义见 [签到接口](src/core/checkin.ts)。

本地使用时，在本地凭据文件中配置账号即可。如需通过 Actions 调度，再按上文配置平台和账号。

## 🧪 本地检查

```sh
bun install --frozen-lockfile
bun run validate
bun run typecheck
bun test
```
