import { emailCredentials, type CheckInResult, type Fetch } from "../../core/checkin";
import { object } from "../../core/config";

const origin = "https://flzt.top";
const userAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36";

export async function checkIn(input: unknown, request: Fetch = fetch): Promise<CheckInResult> {
  const credentials = emailCredentials(input);
  if (!credentials) return { status: "failed", code: "invalid_credentials" };
  try {
    const login = await request(`${origin}/api/v1/passport/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": userAgent },
      body: JSON.stringify(credentials),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const data = object(object(await login.json().catch(() => undefined))?.data);
    const token = data?.auth_data || data?.token;
    if (!login.ok || typeof token !== "string" || !token) {
      return { status: "failed", code: "login_failed" };
    }

    const response = await request(`${origin}/api/v1/user/checkIn`, {
      headers: { authorization: token, "User-Agent": userAgent },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    const result = object(await response.json().catch(() => undefined));
    if (response.ok && result?.status === "success") {
      const details = object(result.data);
      return {
        status: "success",
        code: "checked_in",
        rewardMb: typeof details?.reward_mb === "number" ? details.reward_mb : 0,
        totalTrafficGb: typeof details?.total_checkin_traffic === "number"
          ? details.total_checkin_traffic / 1024 ** 3 : 0,
      };
    }
    if (typeof result?.message === "string" && result.message.includes("already checked in")) {
      return { status: "already_done", code: "already_done" };
    }
    return { status: "failed", code: "checkin_failed" };
  } catch {
    return { status: "failed", code: "request_failed" };
  }
}
