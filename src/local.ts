import { platformEntry, runTask, type CheckInResult } from "./core/checkin";
import { idPattern, object } from "./core/config";
import { reportRound } from "./core/report";

async function main() {
  const [platform, account, ...extra] = Bun.argv.slice(2);
  if (extra.length || platform === "" || account === "") {
    throw new Error("用法：bun run checkin:local [平台 [账号]]");
  }

  const configPath = "config/credentials/local.json";
  const file = Bun.file(new URL(`../${configPath}`, import.meta.url));
  const credentials = object(await file.json().catch(() => undefined));
  if (!credentials) throw new Error(`请创建 ${configPath} 并填写合法的 JSON 对象`);

  const entries: { alias: string; result: CheckInResult }[] = [];
  for (const [platformId, value] of Object.entries(credentials)) {
    if (platform !== undefined && platformId !== platform) continue;
    const accounts = Object.entries(object(value) ?? {}).filter(([id]) => account === undefined || id === account);
    if (!accounts.length) continue;

    const checkIn = await platformEntry(platformId).catch(() => undefined);
    if (!checkIn) {
      console.error(idPattern.test(platformId) ? `无法加载平台 ${platformId} 的签到适配器` : "本地凭据中的平台 ID 无效");
      for (const [id] of accounts) entries.push({ alias: `${platformId}/${id}`, result: { status: "failed", code: "platform_failed" } });
      continue;
    }

    for (const [id, value] of accounts) {
      const input = object(value);
      const result = typeof input?.account === "string" && input.account.trim()
        ? await runTask({ platform: platformId }, JSON.stringify({ ...input, email: input.account }), async () => checkIn)
        : { status: "failed", code: "invalid_credentials" } as const;
      entries.push({ alias: `${platformId}/${id}`, result });
    }
  }
  if (!entries.length) throw new Error(`${configPath} 中没有符合条件的账号凭据`);

  const report = await reportRound(entries, false);
  console.log(report.lines.join("\n"));
  process.exitCode = Number(report.failed);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "本地签到执行失败");
  process.exitCode = 1;
}
