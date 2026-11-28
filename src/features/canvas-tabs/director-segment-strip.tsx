/**
 * DirectorSegmentStrip — 预览区下方片段切换条（C-09 P1）
 *
 * 用途：淘宝切图式横向缩略条，点一下就换段（提示词 / 参考 / 预览全跟着换）。
 * 四态角标：未生成（灰）/ 生成中（脉冲）/ 已完成（实心）/ 失败（红点）。
 * 只排当前集的段；跨集走顶部选集。选中项自动居中滚动。
 */
import { memo, useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import type { ThemeConfig } from '@zeroexo/shared';
import type { SegmentStripState } from './director-segment-strip-state.js';

export interface DirectorSegmentStripItem {
  id: string;
  number: number;
  duration?: number;
  state: SegmentStripState;
  thumbUrl?: string;
  /** 生成中段可选进度（0–1） */
  progress?: number;
}

export interface DirectorSegmentStripProps {
  items: DirectorSegmentStripItem[];
  selectedId?: string | null;
  onSelect: (shotId: string) => void;
  theme: ThemeConfig;
  isDark: boolean;
}

const ITEM_W = 96;
const ITEM_H = 54;
const BAR_H = 64;

const STATE_COLOR = (state: SegmentStripState, isDark: boolean): string => {
  switch (state) {
    case 'generating': return isDark ? '#4d9bff' : '#1677ff';
    case 'done': return isDark ? '#3ecf8e' : '#12a150';
    case 'failed': return isDark ? '#ff6b6b' : '#d93025';
    default: return isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.22)';
  }
};

export const DirectorSegmentStrip = memo(function DirectorSegmentStrip({
  items, selectedId, onSelect, theme, isDark,
}: DirectorSegmentStripProps): ReactElement | null {
  const { t } = useTranslation();
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  useEffect(() => {
    if (!selectedId) return;
    const el = itemRefs.current.get(selectedId);
    if (!el) return;
    el.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [selectedId, items.length]);

  if (!items.length) return null;

  const border = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const bg = theme.toolbar.panel ?? (isDark ? '#1e1e20' : '#fafaf7');
  const accent = theme.toolbar.accent ?? '#1677ff';

  return (
    <div
      data-wb="segment-strip"
      style={{
        height: BAR_H, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6,
        padding: '0 8px', overflowX: 'auto', overflowY: 'hidden',
        borderTop: `1px solid ${border}`, background: bg,
        scrollbarWidth: 'thin',
      }}
    >
      {items.map((it) => {
        const selected = it.id === selectedId;
        const color = STATE_COLOR(it.state, isDark);
        const label = `${t('director.segmentShort', '段')} ${String(it.number).padStart(2, '0')}${
          it.duration ? ` · ${Math.round(it.duration)}s` : ''
        }`;
        const itemStyle: CSSProperties = {
          position: 'relative', flex: `0 0 ${ITEM_W}px`, width: ITEM_W, height: ITEM_H,
          padding: 0, borderRadius: 6, overflow: 'hidden', cursor: 'pointer',
          border: `2px solid ${selected ? accent : border}`,
          background: isDark ? '#26262a' : '#e9e9e4',
          boxShadow: selected ? `0 0 0 1px ${accent} inset` : 'none',
          transition: 'border-color 120ms ease',
        };
        return (
          <button
            key={it.id}
            ref={(el) => {
              if (el) itemRefs.current.set(it.id, el);
              else itemRefs.current.delete(it.id);
            }}
            type="button"
            data-seg-item={it.id}
            data-state={it.state}
            data-selected={selected ? '1' : undefined}
            title={label}
            onClick={() => onSelect(it.id)}
            style={itemStyle}
          >
            {it.thumbUrl ? (
              <img
                src={it.thumbUrl}
                alt=""
                draggable={false}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : null}
            {it.state === 'generating' ? (
              <div
                style={{
                  position: 'absolute', inset: 0,
                  background: `linear-gradient(100deg, transparent 20%, ${color}33 50%, transparent 80%)`,
                  animation: 'wbSegPulse 1.4s ease-in-out infinite',
                }}
              />
            ) : null}
            <div
              style={{
                position: 'absolute', left: 0, right: 0, bottom: 0, padding: '8px 4px 2px',
                fontSize: 9, lineHeight: 1.2, textAlign: 'left', whiteSpace: 'nowrap',
                color: it.thumbUrl ? '#fff' : (isDark ? 'rgba(255,255,255,0.72)' : 'rgba(0,0,0,0.62)'),
                background: it.thumbUrl ? 'linear-gradient(transparent, rgba(0,0,0,0.62))' : 'transparent',
                overflow: 'hidden', textOverflow: 'ellipsis',
              }}
            >
              {label}
            </div>
            <span
              data-seg-badge={it.state}
              style={{
                position: 'absolute', top: 3, right: 3, width: 7, height: 7, borderRadius: '50%',
                background: it.state === 'done' ? color : 'transparent',
                border: `1.5px solid ${color}`,
              }}
            />
            {it.state === 'generating' && typeof it.progress === 'number' ? (
              <div style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${Math.max(2, Math.min(100, it.progress * 100))}%`, background: color }} />
            ) : null}
          </button>
        );
      })}
      <style>{'@keyframes wbSegPulse{0%{opacity:.25}50%{opacity:.85}100%{opacity:.25}}'}</style>
    </div>
  );
});
