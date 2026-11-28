/**
 * 实时预览帧归属（C-09 P4，2026-11-29）
 *
 * 背景：插件按内部 segment_index 推采样帧；一批只跑一段时 index 恒为 1，
 * 重跑「已经有成片」的段时，一旦段号解析不到就整帧被丢掉，
 * 预览区只剩进度条、旧成片又被让位（rerunningSelected）→ 看起来「点了生成什么都没动」。
 *
 * 口径：帧先按段号归属；单段批次无条件归到那段；再退化到运行中段 / 当前选中段。
 * 只有归属到「当前选中段」时才允许把帧画到预览区，避免把别段的画面糊上来。
 */

export function resolvePreviewShotId(args: {
  segmentIndex?: number | null;
  /** 本次批次的段 id（按提交顺序） */
  segmentShotIds: readonly string[];
  /** 运行中段（任务表 currentSegment 对应的段） */
  runningShotId?: string | null;
  /** 当前选中段 */
  selectedShotId?: string | null;
}): string | null {
  const { segmentIndex, segmentShotIds, runningShotId, selectedShotId } = args;
  if (typeof segmentIndex === 'number' && segmentIndex >= 1) {
    const byIndex = segmentShotIds[segmentIndex - 1];
    if (byIndex) return byIndex;
  }
  // 单段批次：段号对不上也必须归到唯一那一段（重跑单段的主场景）
  if (segmentShotIds.length === 1) return segmentShotIds[0] ?? null;
  if (runningShotId) return runningShotId;
  return selectedShotId ?? null;
}

/**
 * 预览区该显示谁：本段在重跑 / 本段已有实时采样帧 → 旧成片让位，进入「生成中」；
 * 否则继续播旧成片（生成别的段时当前段还能点开看）。
 */
export function resolvePreviewStage(args: {
  rerunningSelected: boolean;
  hasLiveFrame: boolean;
  completedVideoKey?: string | null;
}): { videoStorageKey: string | undefined; generating: boolean } {
  const takeOver = args.rerunningSelected || args.hasLiveFrame;
  return {
    videoStorageKey: takeOver ? undefined : (args.completedVideoKey ?? undefined),
    generating: takeOver,
  };
}
