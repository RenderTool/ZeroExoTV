/**
 * canvas-assets/tab-defs - 抽屉分组按钮定义 + 模块挂载规则（纯数据，无组件依赖，导出供结构断言/单测）
 *
 * 2026-11-28 用户口径（高频操作前置，一级按钮，禁止组内胶囊）：
 *   主体 / 分镜历史 / 画布历史 / 公共资产 全部是左侧**独立按钮**，一次点到；
 *   不再有「分镜资产 = 主体 + 分镜历史」「画布资产 = 画布历史 + 公共资产」这层组内 Tab。
 * 顺序固定：主体 → 分镜历史 → 画布历史 → 公共资产 → 任务队列 → 模块独有（画布结构 / 本剧信息）。
 *
 * 2026-11-06 用户指令（本条仍有效）：
 * 1. **加载时机**：画布结构 / 本剧信息是模块专属——不在对应模块时按钮与内容都不挂载；
 * 2. 模块独有分组垫底，面板在首个独有分组上方画分割线。
 */

/** 抽屉分组按钮定义（数组顺序 = sidebar 按钮顺序） */
export const DRAWER_TAB_DEFS = [
  { key: 'subject', labelKey: 'assetLibrary.drawerNav.subject', defaultLabel: '主体', moduleOnly: false },
  { key: 'directorHistory', labelKey: 'assetLibrary.drawerNav.directorHistory', defaultLabel: '分镜', moduleOnly: false },
  { key: 'canvasHistory', labelKey: 'assetLibrary.drawerNav.canvasHistory', defaultLabel: '画布', moduleOnly: false },
  { key: 'library', labelKey: 'assetLibrary.drawerNav.library', defaultLabel: '资产', moduleOnly: false },
  // 任务队列：全局分组（MCP 任务 / 取消运行中或排队中任务）
  { key: 'tasks', labelKey: 'assetLibrary.drawerNav.tasks', defaultLabel: '任务', moduleOnly: false },
  // 模块独有分组垫底：画布结构（层级 / 子画布）、本剧信息（一句话概述 + 标签）
  { key: 'canvasStructure', labelKey: 'assetLibrary.drawerNav.canvasStructure', defaultLabel: '结构', moduleOnly: true },
  { key: 'scriptMeta', labelKey: 'assetLibrary.drawerNav.scriptMeta', defaultLabel: '信息', moduleOnly: true },
] as const;

/** 抽屉分组键（由页签定义直接推导，避免第二份拷贝） */
export type DrawerGroup = (typeof DRAWER_TAB_DEFS)[number]['key'];

/** 抽屉所属模块（= 顶部固定槽位页签；画布副本页签归画布模块） */
export type DrawerModule = 'canvas' | 'script' | 'storyboard' | 'workbench';

/** 每个模块独立挂载自己的分组：画布结构只在画布模块、本剧信息只在剧本/导演台模块（顺序与 DRAWER_TAB_DEFS 一致） */
export const DRAWER_MODULE_GROUPS: Record<DrawerModule, readonly DrawerGroup[]> = {
  canvas: ['subject', 'directorHistory', 'canvasHistory', 'library', 'tasks', 'canvasStructure'],
  script: ['subject', 'directorHistory', 'canvasHistory', 'library', 'tasks', 'scriptMeta'],
  storyboard: ['subject', 'directorHistory', 'canvasHistory', 'library', 'tasks'],
  workbench: ['subject', 'directorHistory', 'canvasHistory', 'library', 'tasks', 'scriptMeta'],
};

/**
 * 顶部页签 key → 抽屉模块。
 * key 口径与 canvas-tab-store 一致：画布槽位 = 'canvas'，副本 = 'canvas:<cid>'，
 * 其余槽位 = '<kind>'（无绑定空态）或 '<kind>:<id>'。
 * 此处只做前缀判定，不 import canvas-tab-store：store 层保持对页签 store 零依赖，单测可独立渲染。
 */
export function resolveDrawerModule(activeTabKey: string): DrawerModule {
  if (activeTabKey === 'canvas' || activeTabKey.startsWith('canvas:')) return 'canvas';
  if (activeTabKey.startsWith('script')) return 'script';
  if (activeTabKey.startsWith('storyboard')) return 'storyboard';
  if (activeTabKey.startsWith('workbench')) return 'workbench';
  return 'canvas';
}
