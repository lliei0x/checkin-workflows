## 📌️ 多平台自动签到

每天北京时间 **08:00** 运行已启用的账号。每轮结果可在 Actions 摘要中查看，也可开启汇总通知。

## ⚙️ 配置账号

1. 在 [账号配置](config/platforms.json) 中找到目标平台，在 `accounts` 添加账号 `id`，并将平台和账号的 `enabled` 都设为 `true`。平台和账号 ID 使用小写英文字母或数字。
2. 在仓库 **Settings → Secrets and variables → Actions** 添加 `CHECKIN_<平台ID>_<账号ID>`，名称转为大写。例如平台 `example`、账号 `main` 对应 `CHECKIN_EXAMPLE_MAIN`。当前适配器使用包含 `email` 和 `password` 的 JSON 凭据。
3. 如需通知，在同一页面添加 [签到工作流](.github/workflows/checkin.yml) 的 `report` 作业所引用的通知 Secret。每轮发送一条汇总。

## ️🚀 手动运行或补跑

打开 **Actions → 每日签到 → Run workflow**，选择默认分支。

| 填写方式 | 运行范围 |
| --- | --- |
| 两项留空 | 所有已启用的账号 |
| 只填 `platform` | 该平台下已启用的账号 |
| 同时填 `platform` 和 `account` | 指定账号 |

运行结束后，可按 `平台ID/账号ID` 在摘要中定位结果。失败时可单独补跑该账号。

## 🧩 接入新平台

在 `src/platforms/<平台ID>/index.ts` 导出 `checkIn(input: unknown): Promise<CheckInResult>`，在 [账号配置](config/platforms.json) 中添加平台和账号。工作流会自动发现已配置的入口。

## 🧪 本地检查

```sh
bun install --frozen-lockfile
bun run validate
bun run typecheck
bun test
```
