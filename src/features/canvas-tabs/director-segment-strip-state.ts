/**
 * 片段切换状态判定（C-09 P1，纯函数，便于单测）
 *
 * 四态优先级：生成中 > 已完成 > 失败 > 未生成。
 * 说明：某段已经有成片、又重跑失败时，仍按「已完成」展示——
 * 用户看的是「这段现在有没有可用画面」，失败详情进版本面板看。
 */
import type { WorkbenchShot } from '@/features/canvas-nodes/storyboard/workbench-types.js';
import { shotVersions } from './shot-cache.js';

export type SegmentStripState = 'empty' | 'generating' | 'done' | 'failed';

export function segmentStripState(shot: Pick<WorkbenchShot, 'cache' | 'media'> | undefined): SegmentStripState {
  if (!shot) return 'empty';
  const versions = shotVersions(shot as WorkbenchShot);
  if (versions.some((v) => v.status === 'generating')) return 'generating';
  if (versions.some((v) => v.status === 'done')) return 'done';
  if (shot.media?.storageKey) return 'done';
  if (versions.some((v) => v.status === 'failed')) return 'failed';
  return 'empty';
}

/** 缩略图取值：只认 http(s)（插件 view URL / 本地媒体 URL），其余交给占位 */
export function isHttpUrl(value: string | undefined | null): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

export function pickSegmentThumb(args: {
  firstFrameUrl?: string;
  previewKey?: string;
  firstFrameKey?: string;
}): string | undefined {
  if (isHttpUrl(args.previewKey)) return args.previewKey;
  if (isHttpUrl(args.firstFrameUrl)) return args.firstFrameUrl;
  if (isHttpUrl(args.firstFrameKey)) return args.firstFrameKey;
  return undefined;
}
