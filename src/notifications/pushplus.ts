import type { Fetch } from "../core/checkin";
import { object } from "../core/config";

export async function sendPushPlus(token: string, lines: string[], request: Fetch = fetch): Promise<boolean> {
  try {
    const response = await request("https://www.pushplus.plus/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        title: "每日签到汇总",
        content: lines.join("\n"),
        template: "txt",
      }),
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    });
    return response.ok && object(await response.json())?.code === 200;
  } catch {
    return false;
  }
}
