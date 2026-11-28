/**
 * 实时预览帧归属测试（C-09 P4）
 * 口径：重跑「已有成片」的单段时，帧必须归到那段，不能被段号解析失败丢掉。
 */
import { describe, expect, it } from 'vitest';
import { resolvePreviewShotId, resolvePreviewStage } from './director-preview-binding.js';

describe('resolvePreviewShotId', () => {
  it('按批次段号归属（多段批次）', () => {
    expect(resolvePreviewShotId({
      segmentIndex: 2,
      segmentShotIds: ['a', 'b', 'c'],
      selectedShotId: 'a',
    })).toBe('b');
  });

  it('单段批次：段号对不上也归到唯一那段（重跑单段的主场景）', () => {
    expect(resolvePreviewShotId({
      segmentIndex: 3,
      segmentShotIds: ['only'],
      selectedShotId: 'other',
    })).toBe('only');
    expect(resolvePreviewShotId({
      segmentIndex: null,
      segmentShotIds: ['only'],
      selectedShotId: 'other',
    })).toBe('only');
  });

  it('段号缺失：退化到运行中段，再退化到当前选中段', () => {
    expect(resolvePreviewShotId({
      segmentIndex: null,
      segmentShotIds: ['a', 'b'],
      runningShotId: 'b',
      selectedShotId: 'a',
    })).toBe('b');
    expect(resolvePreviewShotId({
      segmentIndex: null,
      segmentShotIds: ['a', 'b'],
      selectedShotId: 'a',
    })).toBe('a');
  });

  it('段号越界（插件内部从 1 重新计数）不返回 undefined，按运行段兜底', () => {
    expect(resolvePreviewShotId({
      segmentIndex: 5,
      segmentShotIds: ['a', 'b'],
      selectedShotId: 'a',
    })).toBe('a');
  });

  it('全空：返回 null，调用方据此不画帧', () => {
    expect(resolvePreviewShotId({ segmentShotIds: [] })).toBeNull();
  });
});

describe('resolvePreviewStage（重跑不丢采样）', () => {
  it('本段在重跑：旧成片让位，进入生成中（哪怕还没有帧）', () => {
    expect(resolvePreviewStage({ rerunningSelected: true, hasLiveFrame: false, completedVideoKey: 'cas:old' }))
      .toEqual({ videoStorageKey: undefined, generating: true });
  });

  it('旧成片还在、但本段已收到实时帧：仍然让位（否则帧被 hasVideo 挡掉）', () => {
    expect(resolvePreviewStage({ rerunningSelected: false, hasLiveFrame: true, completedVideoKey: 'cas:old' }))
      .toEqual({ videoStorageKey: undefined, generating: true });
  });

  it('生成别的段：当前段继续播旧成片', () => {
    expect(resolvePreviewStage({ rerunningSelected: false, hasLiveFrame: false, completedVideoKey: 'cas:old' }))
      .toEqual({ videoStorageKey: 'cas:old', generating: false });
  });

  it('没有成片也没有帧：空预览，状态交回调用方', () => {
    expect(resolvePreviewStage({ rerunningSelected: false, hasLiveFrame: false, completedVideoKey: null }))
      .toEqual({ videoStorageKey: undefined, generating: false });
  });
});
