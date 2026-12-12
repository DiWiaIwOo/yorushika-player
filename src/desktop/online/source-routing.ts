/** 按真实账号与可用状态排序音源，绝不把未知会员当作已确认会员，并支持用户自定义偏好顺序。 */
export type SourceId = 'netease' | 'qq' | 'kugou' | 'ytmusic';
export type Availability = 'yes' | 'no' | 'unknown';
export interface SourceState {
  id: SourceId;
  connected: boolean;
  member: Availability;
  available: boolean;
}

export const DEFAULT_SOURCE_ORDER: SourceId[] = ['netease', 'qq', 'kugou', 'ytmusic'];
export const SOURCE_PRIORITY_KEY = 'online-source-priority';

/** 规范化用户保存的音源顺序：去重、过滤非法项，并补齐缺失平台。 */
export function normalizeSourceOrder(input: unknown): SourceId[] {
  const valid: SourceId[] = [];
  if (Array.isArray(input)) {
    for (const item of input) {
      if ((item === 'netease' || item === 'qq' || item === 'kugou' || item === 'ytmusic') && !valid.includes(item)) {
        valid.push(item);
      }
    }
  }
  for (const id of DEFAULT_SOURCE_ORDER) {
    if (!valid.includes(id)) valid.push(id);
  }
  return valid;
}

/** 将指定平台在偏好顺序中上移（-1）或下移（+1）一位，越界时保持原顺序。 */
export function moveSourceOrder(order: SourceId[], id: SourceId, delta: -1 | 1): SourceId[] {
  const list = normalizeSourceOrder(order);
  const index = list.indexOf(id);
  const next = index + delta;
  if (index < 0 || next < 0 || next >= list.length) return list;
  const copy = list.slice();
  [copy[index], copy[next]] = [copy[next], copy[index]];
  return copy;
}

/** 读取本地保存的音源偏好顺序（在无 localStorage 环境下安全回退默认顺序）。 */
export function loadSourceOrder(): SourceId[] {
  try {
    const raw = globalThis.localStorage?.getItem(SOURCE_PRIORITY_KEY);
    return raw ? normalizeSourceOrder(JSON.parse(raw)) : DEFAULT_SOURCE_ORDER.slice();
  } catch {
    return DEFAULT_SOURCE_ORDER.slice();
  }
}

/** 保存用户自定义的音源偏好顺序到本地存储。 */
export function saveSourceOrder(order: SourceId[]): SourceId[] {
  const normalized = normalizeSourceOrder(order);
  try {
    globalThis.localStorage?.setItem(SOURCE_PRIORITY_KEY, JSON.stringify(normalized));
  } catch {
    // 存储不可用时静默忽略，仅保留当前内存顺序
  }
  return normalized;
}

/**
 * 过滤不可用平台并按“已连接/会员档位 + 用户偏好顺序”排序；
 * 若开启 respectUserOrder，则严格以用户手动排列顺序优先，再按连接/会员兜底。
 */
export function rankSources(
  states: SourceState[],
  preferred: SourceId[] = DEFAULT_SOURCE_ORDER,
  respectUserOrder = false
): SourceState[] {
  const order = normalizeSourceOrder(preferred);
  const position = (id: SourceId) => {
    const n = order.indexOf(id);
    return n < 0 ? order.length : n;
  };
  const rank = (s: SourceState) => (s.connected ? (s.member === 'yes' ? 0 : s.member === 'no' ? 1 : 2) : 3);
  return states
    .filter(s => s.available)
    .slice()
    .sort((a, b) => (respectUserOrder ? position(a.id) - position(b.id) || rank(a) - rank(b) : rank(a) - rank(b) || position(a.id) - position(b.id)));
}
