import { emailCredentials, type CheckInResult, type Fetch } from "../../core/checkin";
import { object } from "../../core/config";

const origin = "https://agentrouter.org";
const fallbackQuotaUnit = 500000;

export async function checkIn(input: unknown, request: Fetch = fetch): Promise<CheckInResult> {
  const credentials = emailCredentials(input);
  if (!credentials) return { status: "failed", code: "invalid_credentials" };

  const headers = { Accept: "application/json", Origin: origin, Referer: `${origin}/login` };
  const options = () => ({ redirect: "error" as const, signal: AbortSignal.timeout(15000) });
  let login: Response;
  try {
    login = await request(`${origin}/api/user/login`, {
      ...options(),
      method: "POST",
      headers: {
        ...headers,
        Accept: "application/json, text/plain, */*",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
          + "(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: credentials.email, password: credentials.password }),
    });
  } catch {
    return { status: "failed", code: "request_failed" };
  }
  const contentType = login.headers.get("Content-Type")?.split(";", 1)[0].trim() ?? null;
  const isHtml = contentType?.toLowerCase() === "text/html";
  const json: unknown = await login.json().catch(() => undefined);
  const payload = object(json);
  const user = object(payload?.data);
  if (isHtml || !login.ok || payload?.success !== true || !user) {
    console.warn(JSON.stringify({
      status: login.status,
      contentType,
      jsonParsed: json !== undefined,
      successType: jsonFieldType(payload?.success),
      dataType: jsonFieldType(payload?.data),
    }));
  }
  if (isHtml) return { status: "failed", code: "login_html_response" };
  if (!login.ok) {
    if (login.status === 403) return { status: "failed", code: "login_forbidden" };
    if (login.status === 429) return { status: "failed", code: "login_rate_limited" };
    return { status: "failed", code: "login_http_error" };
  }

  if (payload?.success === false) return { status: "failed", code: "login_rejected" };
  if (payload?.success !== true || !user) {
    return { status: "failed", code: "login_invalid_response" };
  }

  const result = { status: "success", code: "logged_in" } as const;
  const id = user.id;
  if (typeof id !== "number" && (typeof id !== "string" || !id)) {
    return { ...result, warning: "balance_unavailable" };
  }

  try {
    const sessionHeaders = new Headers(headers);
    sessionHeaders.set("New-API-User", String(id));
    const cookies = login.headers.getSetCookie().map(cookie => cookie.split(";", 1)[0]);
    if (cookies.length) sessionHeaders.set("Cookie", cookies.join("; "));
    if (typeof user.access_token === "string" && user.access_token) {
      sessionHeaders.set("Authorization", user.access_token);
    }
    const balance = await request(`${origin}/api/user/self`, { ...options(), headers: sessionHeaders });
    const data = object(await balance.json());
    const rawQuota = object(data?.data)?.quota;
    const quota = numberValue(rawQuota);
    if (!balance.ok || data?.success !== true || !Number.isFinite(quota)) {
      return { ...result, warning: "balance_unavailable" };
    }

    const unit = await quotaUnit(request, options());
    return {
      ...result,
      balanceUsd: Number((quota / (unit ?? fallbackQuotaUnit)).toFixed(2)),
      ...(unit === undefined ? { warning: "fallback_quota_unit" } : {}),
    };
  } catch {
    return { ...result, warning: "balance_unavailable" };
  }
}

function jsonFieldType(value: unknown): string {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

function numberValue(value: unknown): number {
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? Number(value) : NaN;
}

async function quotaUnit(request: Fetch, options: RequestInit): Promise<number | undefined> {
  try {
    const response = await request(`${origin}/api/status`, options);
    const payload = object(await response.json());
    const unit = numberValue(object(payload?.data)?.quota_per_unit);
    if (response.ok && payload?.success === true && Number.isFinite(unit) && unit > 0) return unit;
  } catch {
    // 换算比例的读取失败不会影响登录结果。
  }
}
