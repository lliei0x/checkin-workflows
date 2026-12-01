import { idPattern, object, type Task } from "./config";

export const messages = {
  checked_in: "签到成功",
  already_done: "今日已签到",
  logged_in: "登录成功",
  missing_credentials: "缺少账号 Secret",
  invalid_credentials: "账号 Secret 格式错误",
  login_failed: "登录失败",
  login_rejected: "平台拒绝登录，请核对邮箱密码和账号状态",
  login_forbidden: "登录请求被拒绝（HTTP 403）",
  login_rate_limited: "登录请求被限流（HTTP 429）",
  login_http_error: "登录接口返回 HTTP 错误",
  login_invalid_response: "登录接口响应格式异常",
  login_html_response: "登录接口返回 HTML，预期为 JSON",
  checkin_failed: "签到失败",
  request_failed: "网络请求失败或超时",
  platform_failed: "平台模块执行异常",
} as const;

export const warnings = {
  balance_unavailable: "余额查询失败",
  fallback_quota_unit: "余额按默认换算比例估算",
} as const;

export type CheckInResult = {
  status: "success" | "already_done" | "failed";
  code: keyof typeof messages;
  rewardMb?: number;
  totalTrafficGb?: number;
  balanceUsd?: number;
  warning?: keyof typeof warnings;
};
export type CheckIn = (credentials: unknown) => Promise<CheckInResult>;
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export function emailCredentials(value: unknown) {
  const input = object(value);
  if (typeof input?.email !== "string" || !input.email.trim()
    || typeof input.password !== "string" || !input.password) return undefined;
  return { email: input.email.trim(), password: input.password };
}

export async function platformEntry(id: string): Promise<CheckIn> {
  if (!idPattern.test(id)) throw new Error("平台 ID 无效");
  try {
    const module = await import(`../platforms/${id}/index.ts`);
    if (typeof module.checkIn === "function") return module.checkIn;
  } catch {
    // 加载异常可能含完整路径或模块内部数据。
  }
  throw new Error(`平台 ${id} 缺少可加载的 checkIn 入口`);
}

export function readResult(value: unknown): CheckInResult | undefined {
  const result = object(value);
  if (!result || !["success", "already_done", "failed"].includes(result.status as string)
    || typeof result.code !== "string" || !Object.hasOwn(messages, result.code)) return undefined;
  const safe = { status: result.status, code: result.code } as CheckInResult;
  for (const key of ["rewardMb", "totalTrafficGb", "balanceUsd"] as const) {
    const number = result[key];
    if (typeof number === "number" && Number.isFinite(number)) safe[key] = number;
  }
  if (typeof result.warning === "string" && Object.hasOwn(warnings, result.warning)) {
    safe.warning = result.warning as CheckInResult["warning"];
  }
  return safe;
}

export async function runTask(
  task: Pick<Task, "platform">,
  secret: string | undefined,
  load = platformEntry,
): Promise<CheckInResult> {
  if (!secret) return { status: "failed", code: "missing_credentials" };
  let credentials: unknown;
  try {
    credentials = JSON.parse(secret);
  } catch {
    return { status: "failed", code: "invalid_credentials" };
  }
  try {
    const checkIn = await load(task.platform);
    return readResult(await checkIn(credentials)) ?? { status: "failed", code: "platform_failed" };
  } catch {
    return { status: "failed", code: "platform_failed" };
  }
}
