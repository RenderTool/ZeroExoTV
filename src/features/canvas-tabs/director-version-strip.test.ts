import { describe, expect, it } from 'vitest';
import { versionStripState } from './director-version-strip.js';

describe('版本切换条状态（C-09 P1）', () => {
  it('提交占位 = 生成中；失败留红标；其余（含回写、存量归档为当前）算已完成', () => {
    expect(versionStripState({ status: 'generating' })).toBe('generating');
    expect(versionStripState({ status: 'failed' })).toBe('failed');
    expect(versionStripState({ status: 'done' })).toBe('done');
    expect(versionStripState({ status: 'archived' })).toBe('done');
  });
});
