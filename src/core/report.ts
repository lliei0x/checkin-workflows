import { join } from "node:path";
import { readdir } from "node:fs/promises";
import { messages, readResult, warnings, type CheckInResult } from "./checkin";
import type { Task } from "./config";
import { sendPushPlus } from "../notifications/pushplus";

export async function collectResults(directory: string, tasks: Task[]) {
  const folders = await readdir(directory, { withFileTypes: true }).catch(error => {
    if (error.code !== "ENOENT") throw error;
    return [];
  });
  const latest = new Map<string, { attempt: number; folder: string }>();
  for (const entry of folders) {
    const match = /^checkin-result-([0-9]+)-([a-z0-9]+)-([a-z0-9]+)$/.exec(entry.name);
    if (!entry.isDirectory() || !match) continue;
    const [, attempt, platform, account] = match;
    const key = `${platform}/${account}`;
    if (Number(attempt) > (latest.get(key)?.attempt ?? 0)) {
      latest.set(key, { attempt: Number(attempt), folder: entry.name });
    }
  }
  return Promise.all(tasks.map(async task => {
    const alias = `${task.platform}/${task.account}`;
    const folder = latest.get(alias)?.folder;
    const value: unknown = folder
      ? await Bun.file(join(directory, folder, "result.json")).json().catch(() => undefined)
      : undefined;
    return { alias, result: readResult(value) };
  }));
}

function describe(result: CheckInResult | undefined): string {
  if (!result) return "未完成，缺少有效的任务结果";
  const details = [messages[result.code] as string];
  if (result.rewardMb !== undefined) details.push(`奖励 ${result.rewardMb} MB`);
  if (result.totalTrafficGb !== undefined) details.push(`累计签到流量 ${result.totalTrafficGb.toFixed(2)} GB`);
  if (result.balanceUsd !== undefined) details.push(`余额 $${result.balanceUsd.toFixed(2)}`);
  if (result.warning) details.push(warnings[result.warning]);
  return details.join(" · ");
}

export async function reportRound(
  entries: Awaited<ReturnType<typeof collectResults>>,
  jobFailed: boolean,
  token?: string,
  notify = sendPushPlus,
) {
  const lines = entries.map(({ alias, result }) => `${alias} · ${describe(result)}`);
  if (!entries.length) lines.push("没有启用的签到账号");
  if (jobFailed) lines.push("本轮有账号任务失败，请查看 Actions 作业日志");
  const failed = jobFailed || entries.some(({ result }) => !result || result.status === "failed");
  const notificationFailed = Boolean(token && !await notify(token, lines));
  if (notificationFailed) lines.push("PushPlus 推送失败");
  return { failed, notificationFailed, lines };
}
