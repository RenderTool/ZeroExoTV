/**
 * 抽屉分组按钮 + 模块挂载规则（2026-11-28 用户口径回归）
 *
 * 验收：
 * 1) 主体 / 分镜历史 / 画布历史 / 公共资产 = 四个一级按钮（不再有组内胶囊 Tab）；
 * 2) 模块独有分组（画布结构 / 本剧信息）垫底，上方画分割线；
 * 3) 挂载接线：面板按 visibleGroups 过滤按钮，activeGroup 由 visibleGroups 派生；
 * 4) 面板直挂各分组组件，不再有 MergedAssetsGroup 这层合并容器。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DRAWER_TAB_DEFS, DRAWER_MODULE_GROUPS, resolveDrawerModule } from './tab-defs.js';

/** 读仓库源码（结构断言用；vitest cwd = 仓库根） */
const readSrc = (rel: string): string => readFileSync(resolve(process.cwd(), rel), 'utf-8');

const CONTENT_GROUPS = ['subject', 'directorHistory', 'canvasHistory', 'library'];

describe('抽屉一级按钮（四个高频入口独立）', () => {
  it('顺序固定：主体 → 分镜历史 → 画布历史 → 公共资产 → 任务队列', () => {
    expect(DRAWER_TAB_DEFS.filter((d) => !d.moduleOnly).map((d) => d.key))
      .toEqual([...CONTENT_GROUPS, 'tasks']);
  });

  it('不再保留合并分组 history / assets', () => {
    const keys = DRAWER_TAB_DEFS.map((d) => d.key) as string[];
    expect(keys).not.toContain('history');
    expect(keys).not.toContain('assets');
  });

  it('模块独有分组垫底：画布结构 / 本剧信息', () => {
    expect(DRAWER_TAB_DEFS.filter((d) => d.moduleOnly).map((d) => d.key))
      .toEqual(['canvasStructure', 'scriptMeta']);
    expect(DRAWER_TAB_DEFS.slice(-2).every((d) => d.moduleOnly)).toBe(true);
  });
});

describe('按模块独立挂载（层级/子画布只在画布模块）', () => {
  it('画布模块含画布专属分组，不含本剧信息', () => {
    expect(DRAWER_MODULE_GROUPS.canvas).toEqual([...CONTENT_GROUPS, 'tasks', 'canvasStructure']);
    expect(resolveDrawerModule('canvas')).toBe('canvas');
    expect(resolveDrawerModule('canvas:sc123')).toBe('canvas');
  });

  it('剧本/导演台模块挂本剧信息（垫底），画布模块不挂', () => {
    expect(DRAWER_MODULE_GROUPS.script).toEqual([...CONTENT_GROUPS, 'tasks', 'scriptMeta']);
    expect(DRAWER_MODULE_GROUPS.workbench).toEqual([...CONTENT_GROUPS, 'tasks', 'scriptMeta']);
    expect(DRAWER_MODULE_GROUPS.canvas).not.toContain('scriptMeta');
  });

  it('主体库（storyboard）模块只有全局分组（不挂本剧信息、不挂画布结构）', () => {
    for (const key of ['storyboard:node-1', 'storyboard']) {
      expect([...DRAWER_MODULE_GROUPS[resolveDrawerModule(key)]]).toEqual([...CONTENT_GROUPS, 'tasks']);
    }
  });

  it('未知 key 回落画布模块（不产生空 sidebar）', () => {
    expect(resolveDrawerModule('whatever')).toBe('canvas');
  });
});

describe('面板接线（静态守卫，防回退）', () => {
  it('面板直挂四个分组组件；MergedAssetsGroup 这层合并容器已下线', () => {
    const panel = readSrc('src/features/canvas-assets/CanvasAssetsPanel.tsx');
    expect(panel).toContain('store.visibleGroups.includes');
    expect(panel).toContain('resolveDrawerModule(activeTabKey)');
    expect(panel).toContain("activeGroup === 'subject'");
    expect(panel).toContain("activeGroup === 'directorHistory'");
    expect(panel).toContain("activeGroup === 'canvasHistory'");
    expect(panel).toContain("activeGroup === 'library'");
    expect(panel).toContain('forcedSource="director"');
    expect(panel).toContain('forcedSource="canvas"');
    expect(panel).toContain('lockedScope="library"');
    expect(panel).not.toContain('MergedAssetsGroup');
    expect(panel).toContain('dividerBefore');
    expect(panel).toContain('TaskQueuePanel');
  });

  it('store 的 activeGroup 由 visibleGroups 派生，默认落「主体」', () => {
    const store = readSrc('src/features/canvas-assets/store.ts');
    expect(store).toContain('visibleGroups.includes(activeGroupState)');
    expect(store).toContain("useState<DrawerGroup>('subject')");
  });

  it('抽屉壳层不再自己调层级树 hook，分组组件内部才挂载', () => {
    const shell = readSrc('src/features/hierarchy/components/hierarchy-panel.tsx');
    expect(shell).not.toContain('useHierarchyPanelProps');
    const group = readSrc('src/features/canvas-assets/groups/HierarchyGroup.tsx');
    expect(group).toContain('useHierarchyPanelProps');
  });
});
