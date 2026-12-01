English | [简体中文](README.zh-CN.md)

# Scheduled check-ins

GitHub Actions is scheduled to run daily at **08:00 Beijing time (UTC+8)**. A check-in runs when both its platform and account are enabled. Results appear in the Actions run summary.

## Configure GitHub Actions

1. In [the platform configuration](config/platforms.json), find the platform and add an entry with an `id` under `accounts`. Set `enabled` to `true` for both the platform and the account. IDs may contain lowercase letters and digits.
2. In your repository, go to **Settings → Secrets and variables → Actions** and add a secret named `CHECKIN_<PLATFORM_ID>_<ACCOUNT_ID>` in uppercase. For example, platform `example` and account `main` use `CHECKIN_EXAMPLE_MAIN`. The current adapters expect JSON with `email` and `password` fields.
3. For optional notifications, add the secret referenced by the `report` job in the [check-in workflow](.github/workflows/checkin.yml). It sends one summary per run.

## Run or retry a check-in in Actions

In **Actions**, select the daily check-in workflow defined in [checkin.yml](.github/workflows/checkin.yml), then choose **Run workflow** on the default branch.

| Inputs | Accounts to run |
| --- | --- |
| Leave both blank | All enabled accounts |
| Set `platform` | All enabled accounts for that platform |
| Set `platform` and `account` | The specified account, if enabled |

Find results in the run summary by platform and account ID. To retry a failed account, start a new run for that account.

## Run check-ins locally

Create `config/credentials/local.json` with an `account` and `password` for each platform and account ID. Use the directory name of an existing adapter under `src/platforms/` as the platform ID. Choose your own account IDs. Local check-ins read this file, which Git ignores.

```json
{
  "<platform-id>": {
    "<account-id>": { "account": "example_account", "password": "example_password" }
  }
}
```

| Command | Accounts to run |
| --- | --- |
| `bun run checkin:local` | All accounts in the local credentials file |
| `bun run checkin:local <platform-id>` | All local accounts for that platform |
| `bun run checkin:local <platform-id> <account-id>` | The specified local account |

The command summarizes each account's result. It exits with a nonzero status if any account fails or no matching credentials are found.

## Add a platform

In `src/platforms/<platform-id>/index.ts`, export a named `checkIn` function. It accepts account credentials and returns a `Promise<CheckInResult>`. See the [check-in types](src/core/checkin.ts).

For local use, add an account to the local credentials file. To schedule check-ins in Actions, follow the GitHub Actions setup above.

## Verify locally

```sh
bun install --frozen-lockfile
bun run validate
bun run typecheck
bun test
```
