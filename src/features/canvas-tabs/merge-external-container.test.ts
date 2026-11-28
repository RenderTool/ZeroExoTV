/**
 * 外部容器变更三方合并测试（2026-11-28）
 *
 * 口径（Plan 1.7）：外部内容优先，本地确实改过的片段不丢；本地新增保留；
 * 本地没改的删除跟随磁盘；合并结果与本地一致时不触发 setState。
 */

import { describe, expect, it } from 'vitest';
import { mergeExternalShots, mergeExternalValue } from './merge-external-container.js';

interface Shot { id: string; prompt?: string; number?: number }

const s = (id: string, prompt: string, number = 1): Shot => ({ id, prompt, number });

describe('mergeExternalShots', () => {
  it('本地没改过 → 完全采用磁盘（外部新版本、新提示词都进来）', () => {
    const base = [s('a', 'A'), s('b', 'B')];
    const local = [s('a', 'A'), s('b', 'B')];
    const external = [s('a', 'A'), s('b', 'B'), s('c', 'C')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(r.localKept).toBe(false);
    expect(r.changed).toBe(true);
  });

  it('外部改了某段、本地正在改另一段 → 各自生效，互不覆盖', () => {
    const base = [s('a', 'A'), s('b', 'B')];
    const local = [s('a', 'A2'), s('b', 'B')]; // 本地改 a
    const external = [s('a', 'A'), s('b', 'B2')]; // MCP 改 b
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots).toEqual([s('a', 'A2'), s('b', 'B2')]);
    expect(r.localKept).toBe(true); // a 用的本地内容 → 需要再落盘
  });

  it('同一段两边都改 → 本地胜出（用户手上正在输入的内容不丢）', () => {
    const base = [s('a', 'A')];
    const local = [s('a', 'local-edit')];
    const external = [s('a', 'mcp-edit')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots).toEqual([s('a', 'local-edit')]);
    expect(r.localKept).toBe(true);
  });

  it('本地新增的片段追加在末尾', () => {
    const base = [s('a', 'A')];
    const local = [s('a', 'A'), s('new', 'N', 2)];
    const external = [s('a', 'A')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots.map((x) => x.id)).toEqual(['a', 'new']);
  });

  it('外部删除、本地没改 → 跟随删除', () => {
    const base = [s('a', 'A'), s('b', 'B')];
    const local = [s('a', 'A'), s('b', 'B')];
    const external = [s('a', 'A')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots.map((x) => x.id)).toEqual(['a']);
    expect(r.localKept).toBe(false);
  });

  it('外部删除但本地改过 → 保住本地（不静默丢用户内容）', () => {
    const base = [s('a', 'A'), s('b', 'B')];
    const local = [s('a', 'A'), s('b', 'B-edit')];
    const external = [s('a', 'A')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots.map((x) => x.id)).toEqual(['a', 'b']);
    expect(r.localKept).toBe(true);
  });

  it('顺序以磁盘为准（本地交换顺序未落盘时由外部顺序决定，但内容保留）', () => {
    const base = [s('a', 'A'), s('b', 'B')];
    const local = [s('b', 'B'), s('a', 'A')];
    const external = [s('a', 'A'), s('b', 'B')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.shots.map((x) => x.id)).toEqual(['a', 'b']);
  });

  it('无变化时不标记 changed（避免无意义的 setState）', () => {
    const base = [s('a', 'A')];
    const local = [s('a', 'A')];
    const external = [s('a', 'A')];
    const r = mergeExternalShots({ base, local, external });
    expect(r.changed).toBe(false);
    expect(r.localKept).toBe(false);
  });

  it('空外部 + 本地新增 → 保留本地新增（不会被空磁盘清空）', () => {
    const r = mergeExternalShots({ base: [], local: [s('new', 'N')], external: [] });
    expect(r.shots.map((x) => x.id)).toEqual(['new']);
  });
});

describe('mergeExternalValue（sharedParams）', () => {
  it('本地没改 → 用磁盘', () => {
    const base = { enabled: false };
    const local = { enabled: false };
    const external = { enabled: true };
    expect(mergeExternalValue({ base, local, external })).toEqual({ value: { enabled: true }, localKept: false });
  });

  it('本地改过 → 保留本地', () => {
    const base = { enabled: false };
    const local = { enabled: true };
    const external = { enabled: false, params: { steps: 8 } };
    expect(mergeExternalValue({ base, local, external })).toEqual({ value: { enabled: true }, localKept: true });
  });

  it('本地为空 → 用磁盘', () => {
    expect(mergeExternalValue({ base: undefined, local: undefined, external: { a: 1 } }))
      .toEqual({ value: { a: 1 }, localKept: false });
  });
});
