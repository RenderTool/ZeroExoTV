/**
 * DirectorPromptDiffModal — 片段提示词 diff（C-09 P3）
 *
 * 三档基准：对比当前编辑（默认）/ 对比上一版 / 自选两个版本。
 * 三视图：并排 / 仅原文 / 仅比对文（长提示词可单独通读一侧）。
 * 四节对齐 + 行级增删着色 + 连续相同行折叠。
 */
import { memo, useEffect, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { App, Button, Modal, Segmented, Select } from 'antd';
import { Copy } from 'lucide-react';
import type { ThemeConfig } from '@zeroexo/shared';
import type { WorkbenchShotVersion } from '@/features/canvas-nodes/storyboard/workbench-types.js';
import {
  buildPromptDiff, diffToMarkdown, sortVersionsAsc, versionSummary, type DiffLineRow,
} from './director-versions-model.js';

export type DiffBase = 'current' | 'prev' | 'pick';
export type DiffViewMode = 'split' | 'before' | 'after';

export interface DirectorPromptDiffModalProps {
  open: boolean;
  onClose: () => void;
  versions: readonly WorkbenchShotVersion[];
  currentPrompt: string;
  /** 打开时聚焦的版本（通常是刚切到的那次成功提交） */
  focusVersionId?: string | null;
  theme: ThemeConfig;
  isDark: boolean;
}

const SAME_FOLD_THRESHOLD = 4;

type RenderRow =
  | { kind: 'line'; row: DiffLineRow }
  | { kind: 'fold'; count: number; lines: string[] };

function collapseSameRows(rows: DiffLineRow[]): RenderRow[] {
  const out: RenderRow[] = [];
  let i = 0;
  while (i < rows.length) {
    if (rows[i]!.op !== 'same') {
      out.push({ kind: 'line', row: rows[i]! });
      i += 1;
      continue;
    }
    let j = i;
    while (j < rows.length && rows[j]!.op === 'same') j += 1;
    const run = rows.slice(i, j);
    if (run.length >= SAME_FOLD_THRESHOLD) {
      // 首尾各留一行做上下文，中间折叠
      out.push({ kind: 'line', row: run[0]! });
      out.push({ kind: 'fold', count: run.length - 2, lines: run.slice(1, -1).map((r) => r.text) });
      out.push({ kind: 'line', row: run[run.length - 1]! });
    } else {
      for (const r of run) out.push({ kind: 'line', row: r });
    }
    i = j;
  }
  return out;
}

export const DirectorPromptDiffModal = memo(function DirectorPromptDiffModal({
  open, onClose, versions, currentPrompt, focusVersionId, theme, isDark,
}: DirectorPromptDiffModalProps): ReactElement {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const asc = useMemo(() => sortVersionsAsc(versions), [versions]);
  const ordinalOf = useMemo(() => {
    const m = new Map<string, number>();
    asc.forEach((v, i) => m.set(v.id, i + 1));
    return m;
  }, [asc]);

  const [base, setBase] = useState<DiffBase>('current');
  const [view, setView] = useState<DiffViewMode>('split');
  const [leftId, setLeftId] = useState<string | null>(null);
  const [rightId, setRightId] = useState<string | null>(null);
  const [expandedFolds, setExpandedFolds] = useState<Record<string, boolean>>({});

  // 打开时按 focus 版本重置（切段/切版本自动触发 diff 的入口）
  useEffect(() => {
    if (!open) return;
    const target = focusVersionId ?? asc[asc.length - 1]?.id ?? null;
    const idx = target ? asc.findIndex((v) => v.id === target) : -1;
    setRightId(target);
    setLeftId(idx > 0 ? asc[idx - 1]!.id : null);
    setBase('current');
    setView('split');
    setExpandedFolds({});
  }, [open, focusVersionId, asc]);

  const baseVersion = base === 'pick'
    ? asc.find((v) => v.id === leftId) ?? null
    : base === 'prev'
      ? (() => {
          const idx = rightId ? asc.findIndex((v) => v.id === rightId) : -1;
          return idx > 0 ? asc[idx - 1]! : null;
        })()
      : null;

  const rightVersion = asc.find((v) => v.id === rightId) ?? asc[asc.length - 1] ?? null;

  const beforeText = base === 'current' ? currentPrompt : (baseVersion?.prompt ?? '');
  const afterText = rightVersion?.prompt ?? '';
  const diff = useMemo(() => buildPromptDiff(beforeText, afterText), [beforeText, afterText]);

  const beforeLabel = base === 'current'
    ? t('director.diffCurrentEditing', '当前编辑')
    : base === 'prev'
      ? t('director.diffPrevVersion', '上一版')
      : t('director.diffBefore', '原文');
  const afterLabel = rightVersion
    ? t('director.diffVersionN', '第 {{n}} 版', { n: ordinalOf.get(rightVersion.id) ?? 0 })
    : t('director.diffAfter', '比对文');

  const options = [...asc].reverse().map((v) => ({
    value: v.id,
    label: `#${ordinalOf.get(v.id) ?? 0} · ${new Date(v.createdAt).toLocaleString()} · ${versionSummary(v, 24) || '—'}`,
  }));

  const border = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const muted = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
  const addBg = isDark ? 'rgba(62,207,142,0.14)' : 'rgba(18,161,80,0.10)';
  const delBg = isDark ? 'rgba(255,107,107,0.14)' : 'rgba(217,48,37,0.10)';
  const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

  const renderLine = (row: DiffLineRow, key: string): ReactElement => {
    const hidden = (view === 'before' && row.op === 'add') || (view === 'after' && row.op === 'del');
    const bg = row.op === 'add' ? addBg : row.op === 'del' ? delBg : 'transparent';
    const mark = row.op === 'add' ? '+' : row.op === 'del' ? '-' : ' ';
    return (
      <div
        key={key}
        data-diff-line={row.op}
        style={{
          display: 'flex', gap: 6, padding: '1px 6px', background: bg, borderRadius: 3,
          visibility: hidden ? 'hidden' : 'visible',
          fontSize: 11.5, lineHeight: 1.6, fontFamily: mono, whiteSpace: 'pre-wrap', wordBreak: 'break-word',
        }}
      >
        <span style={{ width: 8, flexShrink: 0, color: muted }}>{mark}</span>
        <span style={{ flex: 1, minWidth: 0 }}>{row.text || '\u00a0'}</span>
      </div>
    );
  };

  const renderRows = (rows: DiffLineRow[], sectionKey: string): ReactElement[] => {
    return collapseSameRows(rows).map((item, idx) => {
      if (item.kind === 'line') return renderLine(item.row, `${sectionKey}-${idx}`);
      const foldId = `${sectionKey}-${idx}`;
      const expanded = !!expandedFolds[foldId];
      return (
        <button
          key={foldId}
          type="button"
          data-diff-fold={foldId}
          onClick={() => setExpandedFolds((m) => ({ ...m, [foldId]: !expanded }))}
          style={{
            display: 'block', width: '100%', textAlign: 'left', padding: '2px 6px', margin: '2px 0',
            background: 'transparent', border: `1px dashed ${border}`, borderRadius: 4,
            color: muted, fontSize: 10.5, cursor: 'pointer',
          }}
        >
          {expanded
            ? item.lines.map((line, i) => (
                <span key={i} style={{ display: 'block', fontFamily: mono, fontSize: 11, whiteSpace: 'pre-wrap' }}>{line || '\u00a0'}</span>
              ))
            : t('director.diffFold', '… {{n}} 行未变（点击展开）', { n: item.count })}
        </button>
      );
    });
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      width={1100}
      styles={{ body: { paddingTop: 8 } }}
      title={(
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, fontWeight: 600 }}>{t('director.diffTitle', '提示词对比')}</span>
          <span style={{ fontSize: 11, color: muted, fontVariantNumeric: 'tabular-nums' }}>
            {t('director.diffStat', '+{{added}} / −{{removed}}', { added: diff.added, removed: diff.removed })}
          </span>
        </div>
      )}
    >
      <div data-director-diff style={{ display: 'flex', flexDirection: 'column', gap: 8, color: theme.toolbar.text }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Segmented
            size="small"
            value={base}
            onChange={(v) => setBase(v as DiffBase)}
            options={[
              { value: 'current', label: t('director.diffBaseCurrent', '对比当前编辑') },
              { value: 'prev', label: t('director.diffBasePrev', '对比上一版') },
              { value: 'pick', label: t('director.diffBasePick', '自选两版') },
            ]}
          />
          <Segmented
            size="small"
            value={view}
            onChange={(v) => setView(v as DiffViewMode)}
            options={[
              { value: 'split', label: t('director.diffViewSplit', '并排') },
              { value: 'before', label: t('director.diffViewBefore', '仅原文') },
              { value: 'after', label: t('director.diffViewAfter', '仅比对文') },
            ]}
          />
          <span style={{ flex: 1 }} />
          <Button
            size="small"
            icon={<Copy size={12} />}
            onClick={() => {
              void navigator.clipboard?.writeText(diffToMarkdown(diff, { before: beforeLabel, after: afterLabel }))
                .then(() => message.success(t('director.diffCopied', '对比结果已复制')))
                .catch(() => message.error(t('director.diffCopyFailed', '复制失败')));
            }}
          >
            {t('director.diffCopy', '复制对比结果')}
          </Button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11 }}>
          {base === 'pick' ? (
            <Select
              size="small"
              style={{ minWidth: 320 }}
              value={leftId ?? undefined}
              options={options}
              onChange={(v) => setLeftId(v)}
              placeholder={t('director.diffPickLeft', '选择原文版本')}
            />
          ) : (
            <span style={{ color: muted }}>{beforeLabel}</span>
          )}
          <span style={{ color: muted }}>→</span>
          {base === 'prev' ? (
            <span style={{ color: muted }}>{afterLabel}</span>
          ) : (
            <Select
              size="small"
              style={{ minWidth: 320 }}
              value={rightId ?? undefined}
              options={options}
              onChange={(v) => setRightId(v)}
              placeholder={t('director.diffPickRight', '选择比对文版本')}
            />
          )}
        </div>

        {!diff.changed ? (
          <div data-diff-empty style={{ padding: '28px 0', textAlign: 'center', fontSize: 12, color: muted }}>
            {t('director.diffIdentical', '与{{name}}一致，没有差异', { name: beforeLabel })}
          </div>
        ) : (
          <div style={{ maxHeight: '62vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {diff.sections.map((section) => (
              <div key={section.key} data-diff-section={section.key} style={{ border: `1px solid ${border}`, borderRadius: 6 }}>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '4px 8px',
                  borderBottom: section.changed ? `1px solid ${border}` : 'none', fontSize: 11,
                }}>
                  <span style={{ fontWeight: 600 }}>{section.title}</span>
                  {section.changed ? (
                    <span style={{ color: muted, fontVariantNumeric: 'tabular-nums' }}>
                      +{section.added} / −{section.removed}
                    </span>
                  ) : (
                    <span style={{ color: muted }}>{t('director.diffSectionSame', '本节无变化')}</span>
                  )}
                </div>
                {section.changed ? (
                  <div style={{ padding: '4px 2px' }}>
                    {view === 'split' ? (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div data-diff-side="before">
                          <div style={{ fontSize: 10, color: muted, padding: '0 6px 2px' }}>{beforeLabel}</div>
                          {renderRows(section.rows.map((r) => (r.op === 'add' ? { op: 'same' as const, text: '' } : r)), `${section.key}-b`)}
                        </div>
                        <div data-diff-side="after">
                          <div style={{ fontSize: 10, color: muted, padding: '0 6px 2px' }}>{afterLabel}</div>
                          {renderRows(section.rows.map((r) => (r.op === 'del' ? { op: 'same' as const, text: '' } : r)), `${section.key}-a`)}
                        </div>
                      </div>
                    ) : (
                      renderRows(section.rows, section.key)
                    )}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
});
