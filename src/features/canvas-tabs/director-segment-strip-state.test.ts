/**
 * 片段切换条状态判定测试（C-09 P1）
 */
import { describe, expect, it } from 'vitest';
import { isHttpUrl, pickSegmentThumb, segmentStripState } from './director-segment-strip-state.js';
import type { WorkbenchShot } from '@/features/canvas-nodes/storyboard/workbench-types.js';

const shot = (patch: Partial<WorkbenchShot>): WorkbenchShot => ({
  id: 's1', number: 1, description: '', shotType: 'medium', duration: 11,
  imagePrompt: '', videoPrompt: '', status: 'draft', clipState: 'empty',
  references: [], paramValues: {}, episodeId: 'ep', cache: { selectedVersionId: '' as unknown as string, versions: [] },
  ...patch,
} as WorkbenchShot);
const media = (storageKey: string) => ({ storageKey, source: 'generated' as const });

describe('segmentStripState', () => {
  it('无缓存无成片 = 未生成', () => {
    expect(segmentStripState(shot({}))).toBe('empty');
    expect(segmentStripState(undefined)).toBe('empty');
  });

  it('有 generating 占位 = 生成中（优先于成片）', () => {
    expect(segmentStripState(shot({
      media: media('cas:old'),
      cache: { selectedVersionId: '', versions: [
        { id: 'ver_a_1_1', storageKey: 'k0', createdAt: '2026-11-29T00:00:00Z', status: 'done' },
        { id: 'ver_tsk_x_1', storageKey: '', createdAt: '2026-11-29T00:01:00Z', status: 'generating' },
      ] },
    }))).toBe('generating');
  });

  it('有成片或 done 版本 = 已完成（即使后来重跑失败也保持已完成）', () => {
    expect(segmentStripState(shot({ media: media('cas:old') }))).toBe('done');
    expect(segmentStripState(shot({
      cache: { selectedVersionId: '', versions: [
        { id: 'ver_a_1_1', storageKey: 'k', createdAt: 'x', status: 'done' },
        { id: 'ver_b_1_1', storageKey: '', createdAt: 'y', status: 'failed' },
      ] },
    }))).toBe('done');
  });

  it('只有失败版本 = 失败', () => {
    expect(segmentStripState(shot({
      cache: { selectedVersionId: '', versions: [
        { id: 'ver_b_1_1', storageKey: '', createdAt: 'y', status: 'failed', error: 'boom' },
      ] },
    }))).toBe('failed');
  });
});

describe('缩略图取值', () => {
  it('只认 http(s)，本地键与非 URL 键一律忽略', () => {
    expect(isHttpUrl('https://x/y.webp')).toBe(true);
    expect(isHttpUrl('cas:abc')).toBe(false);
    expect(isHttpUrl(undefined)).toBe(false);
    expect(pickSegmentThumb({ previewKey: 'image:assets/x.webp', firstFrameUrl: 'https://a/b.webp' })).toBe('https://a/b.webp');
    expect(pickSegmentThumb({ previewKey: 'https://p.webp', firstFrameUrl: 'https://a/b.webp' })).toBe('https://p.webp');
    expect(pickSegmentThumb({})).toBeUndefined();
  });
});
