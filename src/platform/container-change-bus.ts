/**
 * 项目容器外部变更广播（2026-11-28，替代整页刷新兜底）
 *
 * 背景：watcher 发现 storyboard.json / workbench.json 被外部（MCP / 插件落库）改动后，
 * 旧实现是 `window.location.reload()` 整页刷新——运行中的生成批次被清空运行态、
 * 预览断连，用户感受就是「MCP 一更新网页就抖一下、预览没了」。
 *
 * 契约：
 * - watcher 只广播「哪个项目的哪个容器变了」，不做任何写入；
 * - 页面内的容器宿主（导演台页签 / 主体库页签 / 历史抽屉）自行订阅、自行重读；
 * - 重读由订阅方按容器版本号与本地未落盘内容做三方合并（见 mergeExternalShots），
 *   外部内容优先，本地改动不丢；
 * - 广播是即时的、可能重复：订阅方必须能承受同一变更被通知多次（用版本号幂等）。
 */

export type ContainerKind = 'storyboard' | 'workbench';

/** 外部变更事件名（window CustomEvent） */
export const CONTAINER_EXTERNAL_CHANGE_EVENT = 'zeroexo:container-external-change';

export interface ContainerExternalChangeDetail {
  projectId: string;
  kinds: ContainerKind[];
}

/** 从实体文件路径解析项目 id：`projects/<pid>/entities/workbench.json` */
export function parseContainerPath(path: string): { projectId: string; kind: ContainerKind } | null {
  const m = /^projects\/([^/]+)\/entities\/(storyboard|workbench)\.json$/.exec(path);
  if (!m) return null;
  return { projectId: m[1]!, kind: m[2] as ContainerKind };
}

/** 把一批变更路径压成「按项目分组」的广播细节（同一项目多文件合并成一次） */
export function groupContainerChanges(paths: readonly string[]): ContainerExternalChangeDetail[] {
  const byProject = new Map<string, Set<ContainerKind>>();
  for (const p of paths) {
    const parsed = parseContainerPath(p);
    if (!parsed) continue;
    const set = byProject.get(parsed.projectId) ?? new Set<ContainerKind>();
    set.add(parsed.kind);
    byProject.set(parsed.projectId, set);
  }
  return [...byProject].map(([projectId, kinds]) => ({ projectId, kinds: [...kinds] }));
}

/** 广播外部变更（无 window 环境静默跳过：SSR/单测） */
export function publishContainerExternalChange(detail: ContainerExternalChangeDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ContainerExternalChangeDetail>(CONTAINER_EXTERNAL_CHANGE_EVENT, { detail }));
}

/** 订阅外部变更，返回取消函数 */
export function onContainerExternalChange(
  handler: (detail: ContainerExternalChangeDetail) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (e: Event): void => {
    const detail = (e as CustomEvent<ContainerExternalChangeDetail>).detail;
    if (detail && typeof detail.projectId === 'string' && Array.isArray(detail.kinds)) handler(detail);
  };
  window.addEventListener(CONTAINER_EXTERNAL_CHANGE_EVENT, listener);
  return () => window.removeEventListener(CONTAINER_EXTERNAL_CHANGE_EVENT, listener);
}
