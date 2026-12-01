export const idPattern = /^[a-z0-9]+$/;

export type Task = { platform: string; account: string; secret: string };
type Account = { id: string; enabled: boolean };
export type Config = Record<string, { enabled: boolean; accounts: Account[] }>;

export function object(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

export function parseConfig(value: unknown): Config {
  const platforms = object(value);
  if (!platforms) throw new Error("平台配置必须是 JSON 对象");
  const config: Config = Object.create(null);
  for (const [id, value] of Object.entries(platforms)) {
    if (!idPattern.test(id)) throw new Error("平台 ID 只能使用小写字母和数字");
    const platform = object(value);
    if (!platform || Object.keys(platform).some(key => !["enabled", "accounts"].includes(key))
      || typeof platform.enabled !== "boolean" || !Array.isArray(platform.accounts)) {
      throw new Error(`平台 ${id} 的配置无效`);
    }
    const seen = new Set<string>();
    const accounts = platform.accounts.map((value: unknown) => {
      const account = object(value);
      if (!account || Object.keys(account).some(key => !["id", "enabled"].includes(key))
        || typeof account.id !== "string" || !idPattern.test(account.id)
        || typeof account.enabled !== "boolean") {
        throw new Error(`平台 ${id} 的账号配置无效`);
      }
      if (seen.has(account.id)) throw new Error(`平台 ${id} 中存在重复账号 ${account.id}`);
      seen.add(account.id);
      return { id: account.id, enabled: account.enabled };
    });
    config[id] = { enabled: platform.enabled, accounts };
  }
  return config;
}

export function selectTasks(config: Config, platform = "", account = ""): Task[] {
  if (account && !platform) throw new Error("指定账号时必须同时指定平台");
  if (platform && (!Object.hasOwn(config, platform) || !config[platform].enabled)) {
    throw new Error("指定的平台不存在或已停用");
  }
  if (account && !config[platform].accounts.some(entry => entry.id === account && entry.enabled)) {
    throw new Error("指定的账号不存在或已停用");
  }
  const tasks = Object.entries(config).flatMap(([id, entry]) => {
    if (!entry.enabled || (platform && id !== platform)) return [];
    return entry.accounts.filter(item => item.enabled && (!account || item.id === account))
      .map(item => ({ platform: id, account: item.id, secret: `CHECKIN_${id}_${item.id}`.toUpperCase() }));
  });
  if (platform && tasks.length === 0) throw new Error("指定的平台没有启用的账号");
  if (tasks.length > 256) throw new Error("单轮签到最多支持 256 个账号，请缩小运行范围");
  return tasks;
}
