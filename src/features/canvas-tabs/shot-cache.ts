/**
 * 片段缓存（前端视角）：版本历史、当前选中版本与 `media` 投影。
 *
 * 唯一事实源在导演台容器（projects/<id>/entities/workbench.json），MCP 生成成功后写版本；
 * 网页只读/合并/切换版本，不自己生成。存量只有 media 的片段视为一个 legacy 版本。
 */
import type {
  WorkbenchShot,
  WorkbenchShotCache,
  WorkbenchShotGuide,
  WorkbenchShotVersion,
} from '@/features/canvas-nodes/storyboard/workbench-types.js';

export function legacyShotVersion(shot: WorkbenchShot): WorkbenchShotVersion | null {
  const key = shot.media?.storageKey;
  if (!key) return null;
  return {
    id: `ver-legacy-${shot.id}`,
    storageKey: key,
    previewKey: shot.firstFrameKey,
    guide: shot.media?.guide ?? null,
    prompt: shot.media?.prompt ?? shot.imagePrompt ?? '',
    createdAt: shot.media?.createdAt ?? new Date(0).toISOString(),
    status: 'done',
  };
}

export function shotVersions(shot: WorkbenchShot): WorkbenchShotVersion[] {
  const versions = shot.cache?.versions;
  if (Array.isArray(versions) && versions.length > 0) return versions;
  const legacy = legacyShotVersion(shot);
  return legacy ? [legacy] : [];
}

export function selectedShotVersion(shot: WorkbenchShot): WorkbenchShotVersion | null {
  const versions = shotVersions(shot);
  if (versions.length === 0) return null;
  const id = shot.cache?.selectedVersionId;
  return versions.find((v) => v.id === id) ?? versions[versions.length - 1] ?? null;
}

function projectVersion(shot: WorkbenchShot, version: WorkbenchShotVersion): Partial<WorkbenchShot> {
  return {
    media: {
      ...(shot.media ?? {}),
      storageKey: version.storageKey,
      guide: version.guide ?? undefined,
      source: 'generated',
      prompt: version.prompt,
      createdAt: version.createdAt,
    },
    firstFrameKey: version.previewKey,
    status: 'done',
    clipState: 'completed',
  };
}

/** 合并一个由 MCP 落库的版本（幂等：同 id 只留最新一份）并设为当前缓存；
 *  同一 taskId 的网页占位快照同步回收（C-09：一次提交只留一条记录）。 */
export function mergeShotVersion(
  shot: WorkbenchShot,
  version: WorkbenchShotVersion,
): Partial<WorkbenchShot> {
  const existing = shot.cache?.versions ?? shotVersions(shot);
  const merged = [...existing.filter((v) => v.id !== version.id), version];
  const deliveredTaskId = version.taskId ?? taskIdOfVersionId(version.id);
  const versions = deliveredTaskId
    ? merged.filter((v) => !isPendingVersion(v) || (v.taskId ?? taskIdOfVersionId(v.id)) !== deliveredTaskId)
    : merged;
  const cache: WorkbenchShotCache = { selectedVersionId: version.id, versions };
  return { cache, ...projectVersion(shot, version) };
}

/**
 * 切换当前缓存版本：media / 缩略 / 状态全部跟着投影；
 * 同时把该版本的「输入条件」复原回片段上——提示词、参考槽挂载、引导，
 * 这样切历史不是只看画面，而是回到当时那一版真正的提交现场。
 */
export function selectShotVersion(shot: WorkbenchShot, versionId: string): Partial<WorkbenchShot> | null {
  const versions = shotVersions(shot);
  const version = versions.find((v) => v.id === versionId);
  if (!version) return null;
  const restored = restoreVersionInputs(shot, version);
  return {
    cache: { selectedVersionId: version.id, versions },
    ...projectVersion(shot, version),
    ...restored,
  };
}

/** 版本输入条件复原：提示词 + 参考槽（按 storageKey 对齐现有槽位）+ 引导 */
function restoreVersionInputs(shot: WorkbenchShot, version: WorkbenchShotVersion): Partial<WorkbenchShot> {
  const patch: Partial<WorkbenchShot> = {};
  if (typeof version.prompt === 'string' && version.prompt && version.prompt !== shot.imagePrompt) {
    patch.imagePrompt = version.prompt;
  }
  if (version.referenceKeys) {
    patch.references = restoreReferences(shot, version.referenceKeys);
  }
  if (version.guide) {
    patch.guide = restoreGuide(shot, version);
  } else if (version.guideFrames === 0 && shot.guide) {
    patch.guide = undefined;
  }
  return patch;
}

/**
 * 版本里的 guide 只有 id / frames / sha256 / localKey，没有预览来源；
 * 复原时不能整块覆盖列表头的 guide，否则引导槽会丢 storageKey 变成「资产无存储键」。
 * 同一条引导（同 id）→ 保留原有预览字段；换了一条 → 预览回落到该版本自己的产物视频。
 */
function restoreGuide(shot: WorkbenchShot, version: WorkbenchShotVersion): WorkbenchShot['guide'] {
  const guide = version.guide!;
  const current = shot.guide;
  const sameId = current?.id === guide.id;
  const fromVersion = guide as Partial<WorkbenchShotGuide>;
  return {
    ...(current ?? {}),
    ...fromVersion,
    id: guide.id,
    storageKey: sameId
      ? current?.storageKey
      : (version.storageKey || shot.media?.storageKey || current?.storageKey),
    url: sameId ? current?.url : undefined,
    title: current?.title ?? fromVersion.title ?? guide.id,
  };
}

/** 按提交快照复原参考槽：同 storageKey 保留原槽位元数据，快照里有但现已摘下的补最小占位 */
function restoreReferences(shot: WorkbenchShot, keys: string[]): WorkbenchShot['references'] {
  const byKey = new Map<string, NonNullable<WorkbenchShot['references']>[number]>();
  for (const ref of shot.references ?? []) {
    if (ref.storageKey) byKey.set(ref.storageKey, ref);
  }
  return keys.filter(Boolean).map((key, index) => {
    const hit = byKey.get(key);
    if (hit) return hit;
    const tail = key.split('/').pop() || key;
    return {
      id: `ref-restored-${index}`,
      kind: 'image' as const,
      title: tail.replace(/^[a-z]+:/i, ''),
      storageKey: key,
      url: /^https?:\/\//i.test(key) ? key : undefined,
      slotNo: index + 1,
    };
  });
}


/** 删除版本：删的是当前选中版本时切到最新一个仍在的版本；全删光则回到占位态 */
export function deleteShotVersion(shot: WorkbenchShot, versionId: string): Partial<WorkbenchShot> | null {
  const versions = shotVersions(shot);
  const remaining = versions.filter((v) => v.id !== versionId);
  if (remaining.length === versions.length) return null;
  const selectedId = shot.cache?.selectedVersionId;
  if (selectedId !== versionId && versions.some((v) => v.id === selectedId)) {
    return { cache: { selectedVersionId: selectedId!, versions: remaining } };
  }
  const next = remaining[remaining.length - 1];
  if (next) {
    return {
      cache: { selectedVersionId: next.id, versions: remaining },
      ...projectVersion(shot, next),
    };
  }
  return {
    cache: { selectedVersionId: '', versions: [] },
    media: undefined,
    firstFrameKey: undefined,
    status: 'pending',
    clipState: 'placeholder',
  };
}

// ===== 提交快照（C-09，2026-11-29）=====
//
// 口径：点「运行」的瞬间就把这段的提示词/参数/参考槽/引导帧冻结成一个占位版本，
// 之后改提示词只改「当前编辑」，不影响已提交任务；任务回写时按 taskId 把占位版本换成真实版本。

/** 占位版本 id：taskId 内嵌，便于与 MCP 回写版本（ver_<taskId>_<seg>_<n>）配对 */
export function pendingVersionId(taskId: string): string {
  return `ver_pending_${taskId}`;
}

/** 从回写版本 id 里解出 taskId（`ver_<taskId>_<序号>`；taskId 形如 tsk_web_xxx_yyy） */
export function taskIdOfVersionId(versionId: string): string {
  const m = /^ver_([a-z0-9]+(?:[-_][a-z0-9]+)*)_\d+$/i.exec(versionId);
  if (!m) return '';
  const candidate = m[1]!;
  return candidate.startsWith('tsk') ? candidate : '';
}

/** 占位版本（网页提交、还没有产物）判定 */
export function isPendingVersion(version: WorkbenchShotVersion): boolean {
  return version.source === 'web-submit' || version.status === 'generating';
}

export interface ShotSubmissionInput {
  taskId: string;
  /** 提交那一刻的提示词全文（冻结，不随后续编辑变化） */
  prompt: string;
  params?: Record<string, unknown>;
  /** 参考槽快照 */
  referenceKeys?: string[];
  /** 提交时的引导帧数 */
  guideFrames?: number;
  createdAt?: string;
}

/**
 * 提交即建快照：追加一条 generating 占位版本。
 * 不写 media、不动 selectedVersionId —— 不污染预览与历史；同 taskId 只建一次（幂等）。
 */
export function beginShotSubmission(
  shot: WorkbenchShot,
  input: ShotSubmissionInput,
): Partial<WorkbenchShot> | null {
  if (!input.taskId) return null;
  const versions = shot.cache?.versions ?? shotVersions(shot);
  const id = pendingVersionId(input.taskId);
  if (versions.some((v) => v.id === id)) return null;
  const placeholder: WorkbenchShotVersion = {
    id,
    storageKey: '',
    prompt: input.prompt,
    ...(input.params ? { params: input.params } : {}),
    ...(input.referenceKeys?.length ? { referenceKeys: input.referenceKeys } : {}),
    ...(input.guideFrames ? { guideFrames: input.guideFrames } : {}),
    createdAt: input.createdAt ?? new Date().toISOString(),
    status: 'generating',
    taskId: input.taskId,
    source: 'web-submit',
  };
  return {
    cache: { selectedVersionId: shot.cache?.selectedVersionId ?? '', versions: [...versions, placeholder] },
  };
}

/** 运行失败：把该 taskId 的占位版本标成 failed，保留可追溯提示词 */
export function failShotSubmission(
  shot: WorkbenchShot,
  taskId: string,
  error: string,
): Partial<WorkbenchShot> | null {
  if (!taskId) return null;
  const versions = shot.cache?.versions ?? shotVersions(shot);
  const id = pendingVersionId(taskId);
  if (!versions.some((v) => v.id === id)) return null;
  return {
    cache: {
      selectedVersionId: shot.cache?.selectedVersionId ?? '',
      versions: versions.map((v) => (v.id === id ? { ...v, status: 'failed' as const, error } : v)),
    },
  };
}

/** 回收占位版本：真实版本（同 taskId）已回写时删掉占位，避免同一次提交出现两条 */
export function reconcileShotSubmissions(shot: WorkbenchShot): Partial<WorkbenchShot> | null {
  const versions = shot.cache?.versions;
  if (!Array.isArray(versions) || versions.length === 0) return null;
  const deliveredTaskIds = new Set(
    versions
      .filter((v) => !isPendingVersion(v))
      .map((v) => v.taskId ?? taskIdOfVersionId(v.id))
      .filter(Boolean),
  );
  if (deliveredTaskIds.size === 0) return null;
  const kept = versions.filter((v) => {
    if (!isPendingVersion(v)) return true;
    const taskId = v.taskId ?? taskIdOfVersionId(v.id);
    return !taskId || !deliveredTaskIds.has(taskId);
  });
  if (kept.length === versions.length) return null;
  return {
    cache: {
      // 占位版本不参与选中，selectedVersionId 原样保留
      selectedVersionId: shot.cache?.selectedVersionId ?? '',
      versions: kept,
    },
  };
}

/**
 * 过期占位兜底（C-09 P4）：页面崩溃/关标签后 generating 占位没人回收，会一直显示「生成中」。
 * 打开工程时把超过 maxAgeMs 的占位标成 failed（提示词保留），让片段切段条回到可操作状态。
 */
export function expireStaleSubmissions(
  shot: WorkbenchShot,
  maxAgeMs: number,
  now: number = Date.now(),
): Partial<WorkbenchShot> | null {
  const versions = shot.cache?.versions;
  if (!Array.isArray(versions) || versions.length === 0) return null;
  let changed = false;
  const next = versions.map((v) => {
    if (v.status !== 'generating' || !isPendingVersion(v)) return v;
    const at = Date.parse(v.createdAt) || 0;
    if (at > 0 && now - at < maxAgeMs) return v;
    changed = true;
    return { ...v, status: 'failed' as const, error: '提交中断（页面已关闭或任务未回写）' };
  });
  if (!changed) return null;
  return {
    cache: { selectedVersionId: shot.cache?.selectedVersionId ?? '', versions: next },
  };
}
