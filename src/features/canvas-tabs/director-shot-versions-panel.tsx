/**
 * DirectorShotVersionsPanel — 片段提交版本面板（C-09 P2）
 *
 * 位置：左侧提示词面板底部（宿主经 DirectorPromptPanel footerSlot 注入）。
 * 形态：折叠行「提交记录 · N」+ 纵向列表；点一行看当时的提示词全文（只读），
 * 行尾「对比」进 diff Modal、「删除」二次确认（只删快照，不动资产与当前启用版本）。
 */
import { memo, useMemo, useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { App, Popconfirm } from 'antd';
import { ChevronDown, ChevronRight, GitCompare, Trash2 } from 'lucide-react';
import type { ThemeConfig } from '@zeroexo/shared';
import type { WorkbenchShotVersion } from '@/features/canvas-nodes/storyboard/workbench-types.js';
import { humanizeAge, sortVersionsAsc, versionSummary } from './director-versions-model.js';
import { buildPromptDiff } from './director-versions-model.js';

export interface DirectorShotVersionsPanelProps {
  versions: readonly WorkbenchShotVersion[];
  selectedVersionId?: string | null;
  /** 当前编辑区提示词（自动 diff 的「对比当前编辑」基准） */
  currentPrompt: string;
  onDiff: (versionId: string) => void;
  onDelete: (versionId: string) => void;
  theme: ThemeConfig;
  isDark: boolean;
}

const STATUS_COLOR: Record<string, (isDark: boolean) => string> = {
  generating: (d) => (d ? '#4d9bff' : '#1677ff'),
  done: (d) => (d ? '#3ecf8e' : '#12a150'),
  failed: (d) => (d ? '#ff6b6b' : '#d93025'),
  archived: (d) => (d ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.25)'),
};

export const DirectorShotVersionsPanel = memo(function DirectorShotVersionsPanel({
  versions, selectedVersionId, currentPrompt, onDiff, onDelete, theme, isDark,
}: DirectorShotVersionsPanelProps): ReactElement | null {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);

  // 第 N 次提交：按提交时间升序编号，列表倒序展示
  const numbered = useMemo(() => {
    const asc = sortVersionsAsc(versions);
    return asc.map((v, i) => ({ version: v, ordinal: i + 1 })).reverse();
  }, [versions]);

  const viewing = numbered.find((n) => n.version.id === viewingId)?.version ?? null;

  if (!numbered.length) return null;

  const border = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const muted = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.45)';
  const text = theme.toolbar.text;
  const accent = theme.toolbar.accent ?? '#1677ff';

  const statusLabel = (s: string): string => {
    if (s === 'generating') return t('director.versionGenerating', '生成中');
    if (s === 'failed') return t('director.versionFailed', '失败');
    if (s === 'archived') return t('director.versionArchived', '已归档');
    return t('director.versionDone', '已完成');
  };

  const ageLabel = (iso: string): string => {
    const age = humanizeAge(Date.now() - (Date.parse(iso) || Date.now()));
    if (age.unit === 'now') return t('director.timeNow', '刚刚');
    if (age.unit === 'minute') return t('director.timeMinutes', '{{n}} 分钟前', { n: age.value });
    if (age.unit === 'hour') return t('director.timeHours', '{{n}} 小时前', { n: age.value });
    return t('director.timeDays', '{{n}} 天前', { n: age.value });
  };

  return (
    <div
      data-director-versions
      style={{
        flexShrink: 0, marginTop: 12, borderTop: `1px solid ${border}`, paddingTop: 8,
        display: 'flex', flexDirection: 'column', minHeight: 0, color: text,
      }}
    >
      <button
        type="button"
        data-director-versions-toggle
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 6, height: 26, padding: '0 2px',
          background: 'transparent', border: 'none', color: text, cursor: 'pointer', fontSize: 12,
        }}
      >
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <span style={{ fontWeight: 600 }}>{t('director.versionsTitle', '提交记录')}</span>
        <span data-director-versions-count style={{ color: muted, fontVariantNumeric: 'tabular-nums' }}>· {numbered.length}</span>
      </button>

      {open ? (
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, gap: 6 }}>
          <div style={{ maxHeight: 168, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 2 }}>
            {numbered.map(({ version, ordinal }) => {
              const color = (STATUS_COLOR[version.status] ?? STATUS_COLOR.done!)(isDark);
              const isCurrent = version.id === selectedVersionId;
              const isViewing = version.id === viewingId;
              return (
                <div
                  key={version.id}
                  data-director-version-row={version.id}
                  data-status={version.status}
                  onClick={() => {
                    setViewingId((cur) => (cur === version.id ? null : version.id));
                    // 用户 2026-11-29 口径：点到「成功生成」的版本要主动 diff；
                    // 与当前编辑无差异时只轻提示，不弹空 Modal。
                    if (version.status !== 'done') return;
                    const prompt = version.prompt?.trim() ? version.prompt : '';
                    if (!prompt) return;
                    if (buildPromptDiff(currentPrompt, prompt).changed) onDiff(version.id);
                    else message.info(t('director.diffSameAsEditing', '这次提交的提示词与当前编辑一致'));
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 6, height: 26, padding: '0 6px',
                    borderRadius: 5, cursor: 'pointer', fontSize: 11,
                    background: isViewing ? (isDark ? 'rgba(77,155,255,0.14)' : 'rgba(22,119,255,0.08)') : 'transparent',
                    border: `1px solid ${isViewing ? accent : 'transparent'}`,
                  }}
                >
                  <span style={{ width: 22, color: muted, fontVariantNumeric: 'tabular-nums' }}>#{ordinal}</span>
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: color, flexShrink: 0 }} />
                  <span style={{ width: 44, color: muted, flexShrink: 0 }}>{statusLabel(version.status)}</span>
                  <span style={{ color: muted, flexShrink: 0 }}>{ageLabel(version.createdAt)}</span>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {versionSummary(version) || t('director.versionNoPrompt', '（无提示词快照）')}
                  </span>
                  {version.guide || version.guideFrames ? (
                    <span data-version-guide title={t('director.versionHasGuide', '带引导')} style={{ color: muted, flexShrink: 0 }}>
                      {t('director.versionGuideShort', '引导')}
                    </span>
                  ) : null}
                  {isCurrent ? (
                    <span data-version-current title={t('director.versionCurrent', '当前启用')} style={{ color: accent, flexShrink: 0 }}>●</span>
                  ) : null}
                  <button
                    type="button"
                    data-version-diff={version.id}
                    title={t('director.versionDiff', '对比')}
                    onClick={(e) => { e.stopPropagation(); onDiff(version.id); }}
                    style={{ border: 'none', background: 'transparent', color: muted, cursor: 'pointer', padding: 2, display: 'inline-flex' }}
                  >
                    <GitCompare size={12} />
                  </button>
                  <Popconfirm
                    title={t('director.versionDeleteTitle', '删除这条提交快照？')}
                    description={t('director.versionDeleteDesc', '只删快照，不动产物资产与当前启用版本。')}
                    okText={t('common.delete', '删除')}
                    cancelText={t('common.cancel', '取消')}
                    onConfirm={() => {
                      onDelete(version.id);
                      if (viewingId === version.id) setViewingId(null);
                    }}
                  >
                    <button
                      type="button"
                      data-version-delete={version.id}
                      title={t('common.delete', '删除')}
                      onClick={(e) => e.stopPropagation()}
                      style={{ border: 'none', background: 'transparent', color: muted, cursor: 'pointer', padding: 2, display: 'inline-flex' }}
                    >
                      <Trash2 size={12} />
                    </button>
                  </Popconfirm>
                </div>
              );
            })}
          </div>

          {viewing ? (
            <div
              data-director-version-detail
              style={{
                border: `1px solid ${border}`, borderRadius: 6, padding: 8,
                display: 'flex', flexDirection: 'column', gap: 4, minHeight: 0,
              }}
            >
              <div style={{ fontSize: 10, color: muted }}>
                {t('director.versionReadonlyHint', '第 {{n}} 次提交的快照，当前编辑不受影响', {
                  n: numbered.find((n) => n.version.id === viewing.id)?.ordinal ?? 0,
                })}
              </div>
              <div
                data-director-version-text
                style={{
                  maxHeight: 132, overflowY: 'auto', fontSize: 11, lineHeight: 1.55,
                  whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: text,
                }}
              >
                {viewing.prompt?.trim() ? viewing.prompt : t('director.versionNoPrompt', '（无提示词快照）')}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
