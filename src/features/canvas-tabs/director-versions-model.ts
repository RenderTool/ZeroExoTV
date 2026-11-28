/**
 * 片段提交版本 / 提示词 diff 的纯数据层（C-09 P2 / P3）
 *
 * 约定：
 * - 版本按提交时间升序编号（第 1 次提交 = 最早那条），列表展示用倒序。
 * - 提示词按 H3 四节对齐：subject_definitions / detailed_description /
 *   overall_soundscape / non_diegetic_music；无小节标题的老提示词整体进 preamble 单节，
 *   保证老数据也能 diff，不报错、不丢行。
 * - 行级 diff（LCS），不做字符级高亮。
 */
import type { WorkbenchShotVersion } from '@/features/canvas-nodes/storyboard/workbench-types.js';

export type SectionKey =
  | 'preamble'
  | 'subject_definitions'
  | 'detailed_description'
  | 'overall_soundscape'
  | 'non_diegetic_music';

const SECTION_TITLES: Record<SectionKey, string> = {
  preamble: '—',
  subject_definitions: 'subject_definitions',
  detailed_description: 'detailed_description',
  overall_soundscape: 'overall_soundscape',
  non_diegetic_music: 'non_diegetic_music',
};

const SECTION_ORDER: SectionKey[] = [
  'preamble',
  'subject_definitions',
  'detailed_description',
  'overall_soundscape',
  'non_diegetic_music',
];

const KNOWN_KEYS = new Set<SectionKey>([
  'subject_definitions', 'detailed_description', 'overall_soundscape', 'non_diegetic_music',
]);

const HEADER_RE = /^\s*(subject_definitions|detailed_description|overall_soundscape|non_diegetic_music)\s*[:：]?\s*$/i;

export function sectionTitle(key: SectionKey): string {
  return SECTION_TITLES[key];
}

/** 升序（最早在前）；同时间按 id 稳定排序，保证编号不变来变去 */
export function sortVersionsAsc(versions: readonly WorkbenchShotVersion[]): WorkbenchShotVersion[] {
  return [...versions].sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    if (ta !== tb) return ta - tb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/** 首行摘要（跳过空行；空白压缩；超长截断） */export function versionSummary(version: Pick<WorkbenchShotVersion, 'prompt'> | undefined, max = 56): string {
  const prompt = version?.prompt ?? '';
  const line = prompt.split('\n').map((l) => l.trim()).find((l) => l.length > 0) ?? '';
  const flat = line.replace(/\s+/g, ' ');
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export type AgeUnit = 'now' | 'minute' | 'hour' | 'day';
export function humanizeAge(ms: number): { unit: AgeUnit; value: number } {
  if (!Number.isFinite(ms) || ms < 0) return { unit: 'now', value: 0 };
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return { unit: 'now', value: 0 };
  if (minutes < 60) return { unit: 'minute', value: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: 'hour', value: hours };
  return { unit: 'day', value: Math.floor(hours / 24) };
}

export interface PromptSection {
  key: SectionKey;
  title: string;
  lines: string[];
}

/** 按四节标题切分；没有可识别标题时整体作为 preamble */
export function splitPromptSections(text: string): PromptSection[] {
  const lines = (text ?? '').split('\n');
  const buckets = new Map<SectionKey, string[]>();
  let current: SectionKey = 'preamble';
  buckets.set(current, []);
  for (const line of lines) {
    const m = HEADER_RE.exec(line);
    if (m) {
      current = m[1]!.toLowerCase() as SectionKey;
      if (!KNOWN_KEYS.has(current)) current = 'preamble';
      if (!buckets.has(current)) buckets.set(current, []);
      continue;
    }
    buckets.get(current)!.push(line);
  }
  const out: PromptSection[] = [];
  for (const key of SECTION_ORDER) {
    const bucket = buckets.get(key);
    if (!bucket) continue;
    // preamble 全空则整节省略；已知节保留空数组（便于显示「本节新增/清空」）
    if (key === 'preamble' && bucket.every((l) => l.trim() === '')) continue;
    out.push({ key, title: SECTION_TITLES[key], lines: bucket });
  }
  if (!out.length) return [{ key: 'preamble', title: SECTION_TITLES.preamble, lines: [] }];
  return out;
}

export type DiffOp = 'same' | 'add' | 'del';

export interface DiffLineRow {
  op: DiffOp;
  text: string;
}

/** 行级 LCS diff：del = 只在原文、add = 只在比对文 */
export function diffLines(before: readonly string[], after: readonly string[]): DiffLineRow[] {
  const n = before.length;
  const m = after.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i]![j] = before[i] === after[j]
        ? dp[i + 1]![j + 1]! + 1
        : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const rows: DiffLineRow[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (before[i] === after[j]) {
      rows.push({ op: 'same', text: before[i]! });
      i += 1;
      j += 1;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      rows.push({ op: 'del', text: before[i]! });
      i += 1;
    } else {
      rows.push({ op: 'add', text: after[j]! });
      j += 1;
    }
  }
  while (i < n) rows.push({ op: 'del', text: before[i++]! });
  while (j < m) rows.push({ op: 'add', text: after[j++]! });
  return rows;
}

export interface SectionDiff {
  key: SectionKey;
  title: string;
  rows: DiffLineRow[];
  /** 本节是否有增删 */
  changed: boolean;
  added: number;
  removed: number;
  beforeText: string;
  afterText: string;
}

export interface PromptDiff {
  sections: SectionDiff[];
  changed: boolean;
  added: number;
  removed: number;
}

export function buildPromptDiff(beforeText: string, afterText: string): PromptDiff {
  const before = splitPromptSections(beforeText);
  const after = splitPromptSections(afterText);
  const keys: SectionKey[] = [];
  for (const key of SECTION_ORDER) {
    if (before.some((s) => s.key === key) || after.some((s) => s.key === key)) keys.push(key);
  }
  const sections: SectionDiff[] = keys.map((key) => {
    const b = before.find((s) => s.key === key);
    const a = after.find((s) => s.key === key);
    const bLines = b?.lines ?? [];
    const aLines = a?.lines ?? [];
    const rows = diffLines(bLines, aLines);
    const added = rows.filter((r) => r.op === 'add').length;
    const removed = rows.filter((r) => r.op === 'del').length;
    return {
      key,
      title: SECTION_TITLES[key],
      rows,
      changed: added + removed > 0,
      added,
      removed,
      beforeText: bLines.join('\n').trim(),
      afterText: aLines.join('\n').trim(),
    };
  });
  return {
    sections,
    changed: sections.some((s) => s.changed),
    added: sections.reduce((n, s) => n + s.added, 0),
    removed: sections.reduce((n, s) => n + s.removed, 0),
  };
}

/** 对比结果导出 Markdown（「复制对比结果」用） */
export function diffToMarkdown(diff: PromptDiff, labels: { before: string; after: string }): string {
  const out: string[] = [`# ${labels.before} → ${labels.after}`, ''];
  for (const section of diff.sections) {
    if (!section.changed) continue;
    out.push(`## ${section.title}`, '');
    for (const row of section.rows) {
      if (row.op === 'same') continue;
      out.push(`${row.op === 'add' ? '+' : '-'} ${row.text}`);
    }
    out.push('');
  }
  if (!diff.changed) out.push('（无差异）');
  return out.join('\n');
}

// ===== 版本切图条辅助（C-09 P1，2026-11-29 口径修正） =====

/** 只认 http(s)（插件 view URL / 本地媒体 URL），其余交给占位 */
export function isHttpUrl(value: string | undefined | null): value is string {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

/** 版本缩略图：优先插件预览帧 URL，其次首帧，再兜底 undefined */
export function pickVersionThumb(args: {
  previewKey?: string;
  firstFrameUrl?: string;
  firstFrameKey?: string;
}): string | undefined {
  if (isHttpUrl(args.previewKey)) return args.previewKey;
  if (isHttpUrl(args.firstFrameUrl)) return args.firstFrameUrl;
  if (isHttpUrl(args.firstFrameKey)) return args.firstFrameKey;
  return undefined;
}

/** 版本时长（秒）：参数帧数/帧率优先，缺了回落片段时长 */
export function versionSeconds(
  version: Pick<WorkbenchShotVersion, 'params'> | undefined,
  fallback: number,
): number {
  const params = version?.params ?? {};
  const frames = Number(params['frames']);
  const fps = Number(params['frame_rate'] ?? params['fps'] ?? 24);
  if (Number.isFinite(frames) && frames > 0 && Number.isFinite(fps) && fps > 0) {
    return Math.max(1, Math.round(frames / fps));
  }
  return Math.max(0, Math.round(fallback || 0));
}
