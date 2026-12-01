import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { parseConfig, selectTasks } from "./core/config";
import { platformEntry, runTask } from "./core/checkin";
import { collectResults, reportRound } from "./core/report";

async function loadConfig(configFile: URL) {
  const value = await Bun.file(configFile).json()
    .catch(() => { throw new Error("无法读取 config/platforms.json，请检查 JSON 格式"); });
  return parseConfig(value);
}

export async function main(configFile = new URL("../config/platforms.json", import.meta.url)) {
  const [command, ...args] = Bun.argv.slice(2);
  const env = process.env;
  const [platform, account, resultPath = ".checkin/result.json"] = args;
  const config = await loadConfig(configFile);

  if (command === "plan" && args.length <= 2) {
    const tasks = selectTasks(config, platform, account);
    await Promise.all(Object.keys(config).map(platformEntry));
    const matrix = JSON.stringify({ include: tasks });
    if (env.GITHUB_OUTPUT) {
      await appendFile(env.GITHUB_OUTPUT, `has_tasks=${tasks.length > 0}\nmatrix=${matrix}\n`);
    } else {
      console.log(matrix);
    }
    return;
  }
  if (command === "run" && platform && account && args.length <= 3) {
    const [task] = selectTasks(config, platform, account);
    const secret = env.GITHUB_ACTIONS === "true" ? env.CHECKIN_CREDENTIALS : env[task.secret];
    const result = await runTask(task, secret);
    await mkdir(dirname(resultPath), { recursive: true });
    await Bun.write(resultPath, JSON.stringify(result) + "\n");
    console.log(`${platform}/${account} · ${result.code}`);
    process.exitCode = Number(result.status === "failed");
    return;
  }
  if (command === "report" && args.length <= 3) {
    const tasks = selectTasks(config, platform, account);
    const results = await collectResults(args[2] ?? ".checkin/results", tasks);
    const jobFailed = ["failure", "cancelled"].includes(env.CHECKIN_JOB_STATUS ?? "");
    const report = await reportRound(results, jobFailed, env.PUSHPLUS_TOKEN);
    if (env.GITHUB_STEP_SUMMARY) {
      await appendFile(env.GITHUB_STEP_SUMMARY, "# 每日签到汇总\n\n"
        + report.lines.map(line => `- ${line}\n`).join(""));
    } else {
      console.log(report.lines.join("\n"));
    }
    if (report.notificationFailed) console.warn("PushPlus 推送失败");
    process.exitCode = Number(report.failed);
    return;
  }
  throw new Error("用法：plan [平台 [账号]]、run <平台> <账号> [结果文件]、report [平台 [账号 [结果目录]]]");
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "签到命令执行失败");
    process.exitCode = 1;
  }
}
