import { expect, test } from "bun:test";
import { mkdtemp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseConfig, selectTasks } from "../src/core/config";
import { platformEntry, runTask } from "../src/core/checkin";
import { collectResults, reportRound } from "../src/core/report";
import { sendPushPlus } from "../src/notifications/pushplus";

const config = parseConfig({
  flzt: { enabled: true, accounts: [
    { id: "main", enabled: true }, { id: "backup", enabled: false },
  ] },
  agentrouter: { enabled: true, accounts: [{ id: "main", enabled: true }] },
});

test("仓库的 Actions 配置不调度 AgentRouter", async () => {
  const workflowConfig = parseConfig(await Bun.file(new URL("../config/platforms.json", import.meta.url)).json());
  expect(workflowConfig.agentrouter.enabled).toBe(false);
  expect(selectTasks(workflowConfig).some(task => task.platform === "agentrouter")).toBe(false);
});

test("本地签到只读取本地凭据，可按全部账号、平台或单账号运行", async () => {
  const script = `
    Bun.file = path => {
      if (!String(path).endsWith("/config/credentials/local.json")) throw new Error("Unexpected config read");
      return { json: async () => ({ flzt: { main: {} }, agentrouter: {
        localonly: { account: "fixture@example.test", password: "fixture" }, backup: {} }, missing: { sandbox: {} } }) };
    };
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname;
      if (path.endsWith("/login")) {
        const { username, password } = JSON.parse(init.body);
        return Response.json({ success: username === "fixture@example.test" && password === "fixture", data: {} });
      }
      throw new Error("Unexpected request");
    };
    await import("./src/local.ts");
  `;
  const run = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, "-e", script, "local", ...args], { stdout: "pipe", stderr: "pipe" });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited,
    ]);
    return { lines: stdout.trim().split(/\r?\n/), stderr, exitCode };
  };
  const main = "agentrouter/localonly · 登录成功 · 余额查询失败";
  const backup = "agentrouter/backup · 账号 Secret 格式错误";
  expect(await run()).toMatchObject({
    lines: ["flzt/main · 账号 Secret 格式错误", main, backup, "missing/sandbox · 平台模块执行异常"],
    stderr: expect.stringContaining("无法加载平台 missing 的签到适配器"),
    exitCode: 1,
  });
  expect(await run("agentrouter")).toMatchObject({ lines: [main, backup], exitCode: 1 });
  expect(await run("agentrouter", "localonly")).toMatchObject({ lines: [main], exitCode: 0 });
  expect(await run("agentrouter", "main")).toMatchObject({
    stderr: expect.stringContaining("没有符合条件的账号凭据"), exitCode: 1,
  });
});

test("配置直接映射到平台入口和账号矩阵，停用账号不会被调度", async () => {
  expect(selectTasks(config).map(task => task.secret)).toEqual(["CHECKIN_FLZT_MAIN", "CHECKIN_AGENTROUTER_MAIN"]);
  expect(selectTasks(config, "flzt", "main")).toHaveLength(1);
  expect(selectTasks(config, "agentrouter")).toHaveLength(1);
  expect(selectTasks(parseConfig({}))).toEqual([]);
  expect(() => selectTasks(config, "flzt", "backup")).toThrow("账号不存在或已停用");
  expect(() => selectTasks(config, "", "main")).toThrow("必须同时指定平台");
  expect(() => selectTasks(config, "invalid")).toThrow("平台不存在或已停用");
  expect(() => parseConfig({ "../flzt": config.flzt })).toThrow("平台 ID");
  for (const id of Object.keys(config)) expect(typeof await platformEntry(id)).toBe("function");
});

test("失败的账号仍生成结果，其他账号任务可独立执行", async () => {
  const directory = await mkdtemp(join(tmpdir(), "checkin-execution-"));
  const run = async (name: string, value: string) => {
    const path = join(directory, `${name}.json`);
    const child = Bun.spawn([process.execPath, "tests/fixtures/cli.ts", "run", "fixture", "testaccount", path], {
      env: { ...process.env, GITHUB_ACTIONS: "true", CHECKIN_CREDENTIALS: value },
      stdout: "pipe",
    });
    const output = await new Response(child.stdout).text();
    return { exit: await child.exited, output, result: await Bun.file(path).json() };
  };
  const [missing, invalid] = await Promise.all([run("missing", ""), run("invalid", "private-secret")]);
  expect(missing).toMatchObject({ exit: 1, result: { code: "missing_credentials" } });
  expect(invalid).toMatchObject({ exit: 1, result: { code: "invalid_credentials" } });
  expect(invalid.output).not.toContain("private-secret");
});

test("同平台两个账号开启后，一个缺少凭据仍可运行另一个", async () => {
  const both = parseConfig({ flzt: { enabled: true, accounts: [
    { id: "main", enabled: true }, { id: "backup", enabled: true },
  ] } });
  const [main, backup] = selectTasks(both);
  const [failed, success] = await Promise.all([
    runTask(main, undefined),
    runTask(backup, '{"fixture":true}', async () => async input => {
      expect(input).toEqual({ fixture: true });
      return { status: "success", code: "checked_in" };
    }),
  ]);
  expect(failed.status).toBe("failed");
  expect(success.status).toBe("success");
});

test("按预期清单汇总最新结果，并把缺失结果和推送失败分别显示", async () => {
  const directory = await mkdtemp(join(tmpdir(), "checkin-report-"));
  for (const [attempt, status, code] of [
    [2, "failed", "checkin_failed"], [10, "already_done", "already_done"],
  ]) {
    const folder = join(directory, `checkin-result-${attempt}-flzt-main`);
    await mkdir(folder);
    await Bun.write(join(folder, "result.json"), JSON.stringify({ status, code, secret: "private-secret" }));
  }
  const entries = await collectResults(directory, selectTasks(config));
  let pushes = 0;
  const report = await reportRound(entries, false, "fake-token", async (_token, lines) => {
    pushes += 1;
    expect(lines).toHaveLength(2);
    return false;
  });
  expect(pushes).toBe(1);
  expect(report.failed).toBe(true);
  expect(report.notificationFailed).toBe(true);
  expect(report.lines).toEqual([
    "flzt/main · 今日已签到",
    "agentrouter/main · 未完成，缺少有效的任务结果",
    "PushPlus 推送失败",
  ]);
  expect((await reportRound(entries.slice(0, 1), false, "fake-token", async () => false)).failed).toBe(false);
});

test("PushPlus 的 HTTP 成功仍需检查响应业务状态", async () => {
  expect(await sendPushPlus("fake-token", ["flzt/main · 签到成功"], async (_url, init) => {
    expect(JSON.parse(String(init?.body)).content).toBe("flzt/main · 签到成功");
    return Response.json({ code: 400 });
  })).toBe(false);
});
