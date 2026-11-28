/**
 * 外部容器变更 → 本地内存三方合并（2026-11-28）
 *
 * 场景：MCP / 插件把生成结果写进 workbench.json，watcher 广播外部变更。
 * 旧实现整页刷新；现在就地重读，但必须保证：
 * - 外部内容优先（MCP 新片段 / 新版本 / 新提示词不能被旧内存覆盖）；
 * - 用户正在编辑、还没落盘的内容不能丢（本地确实改过的条目本地胜出）；
 * - 每次重读都可重复执行（同版本重复广播无副作用）。
 *
 * 三方：base = 上次与磁盘同步的内容；local = 当前内存；external = 刚读到的磁盘内容。
 */

const keyOf = (value: unknown): string => JSON.stringify(value ?? null);

export interface MergeShotsResult<T> {
  shots: T[];
  /** true = 合并结果里保留了本地改动（调用方需要再落盘一次） */
  localKept: boolean;
  /** 是否有任何变化（false = 与当前内存一致，不必 setState） */
  changed: boolean;
}

/**
 * 片段数组按 id 合并：
 * - 顺序与成员以磁盘为准；
 * - 外部有、本地也有的 id：本地相对 base 改过 → 用本地，否则用磁盘；
 * - 外部没有、本地新增（base 无）→ 追加；
 * - 外部没有、base 有，但本地改过 → 保留（不静默丢用户刚写的内容）；
 * - 外部没有、base 有、本地没改过 → 跟随磁盘删除。
 */
export function mergeExternalShots<T extends { id: string }>(args: {
  base: readonly T[];
  local: readonly T[];
  external: readonly T[];
}): MergeShotsResult<T> {
  const { base, local, external } = args;
  const baseById = new Map(base.map((s) => [s.id, s]));
  const localById = new Map(local.map((s) => [s.id, s]));
  const externalIds = new Set(external.map((s) => s.id));

  const localChanged = (id: string): boolean => {
    const l = localById.get(id);
    if (!l) return false;
    const b = baseById.get(id);
    if (!b) return true;
    return keyOf(l) !== keyOf(b);
  };

  const shots: T[] = [];
  for (const e of external) {
    const l = localById.get(e.id);
    shots.push(l && localChanged(e.id) ? l : e);
  }
  for (const l of local) {
    if (externalIds.has(l.id)) continue;
    const inBase = baseById.has(l.id);
    if (!inBase) {
      shots.push(l); // 本地新增
      continue;
    }
    if (localChanged(l.id)) shots.push(l); // 外部删除但本地有改动 → 保住
  }

  const changed = keyOf(shots) !== keyOf(local);
  const localKept = keyOf(shots) !== keyOf(external);
  return { shots, localKept, changed };
}

export interface MergeValueResult<T> {
  value: T;
  localKept: boolean;
}

/**
 * 标量/对象合并（如 sharedParams）：本地相对 base 没动过 → 用磁盘；动过 → 用本地。
 */
export function mergeExternalValue<T>(args: {
  base: T | undefined;
  local: T | undefined;
  external: T | undefined;
}): MergeValueResult<T | undefined> {
  const { base, local, external } = args;
  if (local === undefined) return { value: external, localKept: false };
  if (keyOf(local) === keyOf(base)) return { value: external, localKept: false };
  return { value: local, localKept: true };
}
