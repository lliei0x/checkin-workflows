import { expect, spyOn, test } from "bun:test";
import { checkIn } from "./index";

const credentials = { email: "fixture@example.test", password: "fake-password" };

test("使用当前登录的 Cookie、用户 ID 和换算比例查询余额", async () => {
  const paths: string[] = [];
  const result = await checkIn(credentials, async (url, init) => {
    const path = new URL(url).pathname;
    paths.push(path);
    if (path.endsWith("/login")) {
      const requestHeaders = new Headers(init?.headers);
      expect(requestHeaders.get("Accept")).toBe("application/json, text/plain, */*");
      expect(requestHeaders.get("User-Agent")).toBe(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
          + "(KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
      );
      expect(JSON.parse(String(init?.body))).toEqual({ username: credentials.email, password: credentials.password });
      const headers = new Headers();
      headers.append("Set-Cookie", "session=fixture-session; Path=/; HttpOnly");
      headers.append("Set-Cookie", "other=fixture-other; Path=/");
      return Response.json({ success: true, data: { id: 21, checked_in: true } }, { headers });
    }
    if (path.endsWith("/self")) {
      const headers = new Headers(init?.headers);
      expect(headers.get("Cookie")).toBe("session=fixture-session; other=fixture-other");
      expect(headers.get("New-API-User")).toBe("21");
      return Response.json({ success: true, data: { quota: "1250000" } });
    }
    expect(new Headers(init?.headers).has("Cookie")).toBe(false);
    return Response.json({ success: true, data: { quota_per_unit: 250000 } });
  });
  expect(paths).toEqual(["/api/user/login", "/api/user/self", "/api/status"]);
  expect(result).toEqual({ status: "success", code: "logged_in", balanceUsd: 5 });
});

test("登录成功后余额查询失败时保留成功状态", async () => {
  const result = await checkIn(credentials, async url => url.endsWith("/login")
    ? Response.json({ success: true, data: { id: 21 } })
    : new Response("private-response", { status: 503 }));
  expect(result).toEqual({ status: "success", code: "logged_in", warning: "balance_unavailable" });
});

test("HTTP 200 的业务错误仍算登录失败", async () => {
  const result = await checkIn(credentials, async () => Response.json({
    success: false,
    message: "private-response",
  }));
  expect(result).toEqual({ status: "failed", code: "login_rejected" });
});

test("区分登录 HTTP 错误和响应格式异常，不返回原始正文", async () => {
  for (const [status, code] of [
    [403, "login_forbidden"],
    [429, "login_rate_limited"],
    [503, "login_http_error"],
    [200, "login_invalid_response"],
  ] as const) {
    const result = await checkIn(credentials, async () => new Response("private-response", { status }));
    expect(result).toEqual({ status: "failed", code });
  }
});

test("登录失败日志只包含脱敏后的响应元数据", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    const result = await checkIn(credentials, async () => new Response("<html>private-response</html>", {
      status: 200,
      headers: { "Content-Type": "Text/HTML; charset=utf-8", "Set-Cookie": "session=fixture-session" },
    }));
    expect(result).toEqual({ status: "failed", code: "login_html_response" });
    await checkIn(credentials, async () => Response.json({ success: "private-value", data: null }));

    expect(warn.mock.calls).toEqual([
      [JSON.stringify({ status: 200, contentType: "Text/HTML", jsonParsed: false, successType: "undefined", dataType: "undefined" })],
      [JSON.stringify({ status: 200, contentType: "application/json", jsonParsed: true, successType: "string", dataType: "null" })],
    ]);
  } finally {
    warn.mockRestore();
  }
});
