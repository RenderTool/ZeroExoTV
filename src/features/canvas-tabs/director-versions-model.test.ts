/**
 * 版本列表 / 提示词 diff 纯函数测试（C-09 P2 P3）
 */
import { describe, expect, it } from 'vitest';
import {
  buildPromptDiff, diffLines, diffToMarkdown, humanizeAge, isHttpUrl, pickVersionThumb, sortVersionsAsc, splitPromptSections, versionSeconds, versionSummary,
} from './director-versions-model.js';
import type { WorkbenchShotVersion } from '@/features/canvas-nodes/storyboard/workbench-types.js';

const ver = (id: string, createdAt: string, prompt = '', status: WorkbenchShotVersion['status'] = 'done'): WorkbenchShotVersion => ({
  id, storageKey: `k-${id}`, createdAt, prompt, status,
});

const PROMPT_A = [
  'subject_definitions:',
  '@Picture1 is a hunter.',
  'detailed_description:',
  'Wide shot of the camp.',
  'The fire is low.',
  'overall_soundscape:',
  'Wind and crackling fire.',
  'non_diegetic_music:',
  'Low drone.',
].join('\n');

const PROMPT_B = [
  'subject_definitions:',
  '@Picture1 is a hunter.',
  'detailed_description:',
  'Wide shot of the camp at dusk.',
  'The fire is low.',
  'overall_soundscape:',
  'Wind and crackling fire.',
  'non_diegetic_music:',
  'Low drone.',
].join('\n');

describe('版本列表模型', () => {
  it('按提交时间升序，序号对应「第 N 次提交」', () => {
    const asc = sortVersionsAsc([
      ver('b', '2026-11-29T01:00:00Z'),
      ver('a', '2026-11-29T00:00:00Z'),
      ver('c', '2026-11-29T02:00:00Z'),
    ]);
    expect(asc.map((v) => v.id)).toEqual(['a', 'b', 'c']);
  });

  it('摘要取首个非空行、压缩空白并截断', () => {
    expect(versionSummary({ prompt: '\n\n  hello   world  \nsecond' })).toBe('hello world');
    expect(versionSummary({ prompt: 'x'.repeat(80) }, 10)).toBe(`${'x'.repeat(10)}…`);
    expect(versionSummary({ prompt: '' })).toBe('');
  });

  it('相对时间分档', () => {
    expect(humanizeAge(500).unit).toBe('now');
    expect(humanizeAge(3 * 60_000)).toEqual({ unit: 'minute', value: 3 });
    expect(humanizeAge(5 * 3600_000)).toEqual({ unit: 'hour', value: 5 });
    expect(humanizeAge(3 * 86400_000)).toEqual({ unit: 'day', value: 3 });
    expect(humanizeAge(-1).unit).toBe('now');
  });
});

describe('四节切分与 diff', () => {
  it('按四节标题切分，preamble 全空时省略', () => {
    const sections = splitPromptSections(PROMPT_A);
    expect(sections.map((s) => s.key)).toEqual([
      'subject_definitions', 'detailed_description', 'overall_soundscape', 'non_diegetic_music',
    ]);
    expect(sections[0]!.lines).toEqual(['@Picture1 is a hunter.']);
  });

  it('老提示词没有小节标题 → 整体进 preamble，不丢行', () => {
    const sections = splitPromptSections('line1\nline2');
    expect(sections).toHaveLength(1);
    expect(sections[0]!.key).toBe('preamble');
    expect(sections[0]!.lines).toEqual(['line1', 'line2']);
  });

  it('行级 LCS：改动表现为一对 del/add，未变行为 same', () => {
    const rows = diffLines(['a', 'b', 'c'], ['a', 'B', 'c']);
    expect(rows.map((r) => r.op)).toEqual(['same', 'del', 'add', 'same']);
    expect(rows[1]!.text).toBe('b');
    expect(rows[2]!.text).toBe('B');
  });

  it('整节新增/删除也能识别', () => {
    const rows = diffLines([], ['x', 'y']);
    expect(rows.every((r) => r.op === 'add')).toBe(true);
    expect(diffLines(['x'], []).every((r) => r.op === 'del')).toBe(true);
  });

  it('buildPromptDiff 只把改动的节标记为 changed，并统计增删', () => {
    const diff = buildPromptDiff(PROMPT_A, PROMPT_B);
    expect(diff.changed).toBe(true);
    const dd = diff.sections.find((s) => s.key === 'detailed_description')!;
    expect(dd.changed).toBe(true);
    expect(dd.added).toBe(1);
    expect(dd.removed).toBe(1);
    expect(diff.sections.find((s) => s.key === 'overall_soundscape')!.changed).toBe(false);
    expect(diff.added).toBe(1);
    expect(diff.removed).toBe(1);
  });

  it('同一份文本 diff 为无差异', () => {
    const diff = buildPromptDiff(PROMPT_A, PROMPT_A);
    expect(diff.changed).toBe(false);
    expect(diffToMarkdown(diff, { before: '当前编辑', after: '第 3 版' })).toContain('（无差异）');
  });

  it('导出 Markdown 只带改动行', () => {
    const md = diffToMarkdown(buildPromptDiff(PROMPT_A, PROMPT_B), { before: '当前编辑', after: '第 3 版' });
    expect(md).toContain('- Wide shot of the camp.');
    expect(md).toContain('+ Wide shot of the camp at dusk.');
    expect(md).not.toContain('Wind and crackling fire.');
  });
});

describe('版本切图条辅助', () => {
  it('缩略图只认 http(s)，本地键一律忽略', () => {
    expect(isHttpUrl('https://x/y.webp')).toBe(true);
    expect(isHttpUrl('cas:abc')).toBe(false);
    expect(pickVersionThumb({ previewKey: 'image:assets/x.webp', firstFrameUrl: 'https://a/b.webp' })).toBe('https://a/b.webp');
    expect(pickVersionThumb({ previewKey: 'https://p.webp', firstFrameUrl: 'https://a/b.webp' })).toBe('https://p.webp');
    expect(pickVersionThumb({})).toBeUndefined();
  });

  it('版本时长优先帧数/帧率，缺了回落片段时长', () => {
    expect(versionSeconds({ params: { frames: 240, frame_rate: 24 } }, 5)).toBe(10);
    expect(versionSeconds({ params: { frames: 240, fps: 24 } }, 5)).toBe(10);
    expect(versionSeconds({ params: {} }, 11)).toBe(11);
    expect(versionSeconds(undefined, 0)).toBe(0);
  });
});
