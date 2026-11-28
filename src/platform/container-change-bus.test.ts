/**
 * 容器外部变更广播测试（2026-11-28）
 * 覆盖：路径解析、按项目分组、广播/订阅闭环（重复广播可承受）。
 */

import { describe, expect, it, vi } from 'vitest';
import {
  groupContainerChanges,
  onContainerExternalChange,
  parseContainerPath,
  publishContainerExternalChange,
} from './container-change-bus.js';

describe('parseContainerPath', () => {
  it('解析 workbench / storyboard 路径', () => {
    expect(parseContainerPath('projects/p1/entities/workbench.json')).toEqual({ projectId: 'p1', kind: 'workbench' });
    expect(parseContainerPath('projects/p2/entities/storyboard.json')).toEqual({ projectId: 'p2', kind: 'storyboard' });
  });

  it('非容器路径（script / assets / 其他目录）不识别', () => {
    expect(parseContainerPath('projects/p1/entities/script.json')).toBeNull();
    expect(parseContainerPath('.lf/zeroexo/app_meta/projects.json')).toBeNull();
    expect(parseContainerPath('projects/p1/entities/workbench.json.bak')).toBeNull();
  });
});

describe('groupContainerChanges', () => {
  it('同一项目的两个容器合并成一条广播', () => {
    expect(groupContainerChanges([
      'projects/p1/entities/workbench.json',
      'projects/p1/entities/storyboard.json',
      'projects/p2/entities/workbench.json',
      '.lf/zeroexo/app_meta/projects.json',
    ])).toEqual([
      { projectId: 'p1', kinds: ['workbench', 'storyboard'] },
      { projectId: 'p2', kinds: ['workbench'] },
    ]);
  });

  it('没有容器路径时返回空数组（脚本/列表变更不广播容器）', () => {
    expect(groupContainerChanges(['projects/p1/entities/script.json'])).toEqual([]);
  });
});

describe('广播 / 订阅', () => {
  it('订阅方拿到项目与容器类型；取消订阅后不再收到', () => {
    const seen: Array<{ projectId: string; kinds: string[] }> = [];
    const off = onContainerExternalChange((d) => seen.push(d));

    publishContainerExternalChange({ projectId: 'p1', kinds: ['workbench'] });
    publishContainerExternalChange({ projectId: 'p2', kinds: ['storyboard'] });
    expect(seen).toEqual([
      { projectId: 'p1', kinds: ['workbench'] },
      { projectId: 'p2', kinds: ['storyboard'] },
    ]);

    off();
    publishContainerExternalChange({ projectId: 'p1', kinds: ['workbench'] });
    expect(seen).toHaveLength(2);
  });

  it('同一变更重复广播是可承受的（订阅方负责按版本号幂等）', () => {
    const handler = vi.fn();
    const off = onContainerExternalChange(handler);
    publishContainerExternalChange({ projectId: 'p1', kinds: ['workbench'] });
    publishContainerExternalChange({ projectId: 'p1', kinds: ['workbench'] });
    expect(handler).toHaveBeenCalledTimes(2);
    off();
  });

  it('非法 detail 不会被当成容器变更派发', () => {
    const handler = vi.fn();
    const off = onContainerExternalChange(handler);
    window.dispatchEvent(new CustomEvent('zeroexo:container-external-change', { detail: { projectId: '', kinds: null } }));
    window.dispatchEvent(new CustomEvent('zeroexo:container-external-change', { detail: undefined }));
    expect(handler).not.toHaveBeenCalled();
    off();
  });
});
