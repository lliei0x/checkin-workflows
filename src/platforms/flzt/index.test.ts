import { expect, test } from "bun:test";
import { checkIn } from "./index";

const credentials = { email: "fixture@example.test", password: "fake-password" };

test("使用登录令牌签到并保留奖励流量", async () => {
  const calls: string[] = [];
  const result = await checkIn(credentials, async (url, init) => {
    calls.push(new URL(url).pathname);
    if (calls.length === 1) {
      expect(JSON.parse(String(init?.body))).toEqual(credentials);
      return Response.json({ data: { auth_data: "fixture-auth" } });
    }
    expect(new Headers(init?.headers).get("authorization")).toBe("fixture-auth");
    return Response.json({ status: "success", data: { reward_mb: 50, total_checkin_traffic: 2 * 1024 ** 3 } });
  });
  expect(calls).toEqual(["/api/v1/passport/auth/login", "/api/v1/user/checkIn"]);
  expect(result).toEqual({ status: "success", code: "checked_in", rewardMb: 50, totalTrafficGb: 2 });
});

test("今日已签与真实失败返回不同结果，响应内容不会带入结果", async () => {
  for (const [message, status, code] of [
    ["already checked in", "already_done", "already_done"],
    ["private-response", "failed", "checkin_failed"],
  ] as const) {
    const result = await checkIn(credentials, async url => url.endsWith("/login")
      ? Response.json({ data: { token: "fixture-auth" } })
      : Response.json({ message }, { status: 400 }));
    expect(result).toEqual({ status, code });
  }
});
