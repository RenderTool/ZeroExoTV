/**
 * DirectorVersionStrip — 预览画面下方的「本片段版本」快速切换条（C-09 P1）
 *
 * 用户口径（2026-11-29 澄清）：这里排的是**当前这一个片段自己的多次生成**——
 * 淘宝商品缩略那种「一排缩略，点一下就看那一版」，点选即切当前版本、预览跟着换。
 * 提交即生成的版本（status=generating）在末尾固定占一个占位插槽：
 * 有实时采样帧就显示采样 + 脉冲，没有就显示「生成中」，保证重跑时看得到进度。
 * 比对入口不在这条上，在提示词面板标题行的胶囊组里。
 */
import { memo, useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Film, Loader2 } from 'lucide-react';
import type { ThemeConfig } from '@zeroexo/shared';
import type { WorkbenchShotVersion } from '../canvas-nodes/storyboard/workbench-types.js';
import { ThumbImage } from './thumb-image.js';

export type VersionStripState = 'generating' | 'done' | 'failed';

export interface DirectorVersionStripItem {
  id: string;
  /** 版本次序号（1 起，按提交时间升序） */
  number: number;
  seconds?: number;
  state: VersionStripState;
  /** CAS 键或本地媒体键（ThumbImage 负责解析） */
  coverKey?: string;
  /** 直接可用的 http(s) 缩略（插件预览帧 / 实时采样帧） */
  thumbUrl?: string;
  /** 悬浮说明：提示词首行摘要 */
  hint?: string;
}

export interface DirectorVersionStripProps {
  items: DirectorVersionStripItem[];
  selectedId?: string | null;
  onSelect: (versionId: string) => void;
  theme: ThemeConfig;
  isDark: boolean;
}

/** 版本 → 条上状态：提交占位 = 生成中，失败留红角标，其余算已完成 */
export function versionStripState(version: Pick<WorkbenchShotVersion, 'status'>): VersionStripState {
  if (version.status === 'generating') return 'generating';
  if (version.status === 'failed') return 'failed';
  return 'done';
}

const ITEM_W = 96;
const ITEM_H = 54;
const BAR_H = 64;

const STATE_COLOR: Record<VersionStripState, (isDark: boolean) => string> = {
  generating: (d) => (d ? '#4d9bff' : '#1677ff'),
  done: (d) => (d ? '#3ecf8e' : '#12a150'),
  failed: (d) => (d ? '#ff6b6b' : '#d93025'),
};

export const DirectorVersionStrip = memo(function DirectorVersionStrip({
  items, selectedId, onSelect, theme, isDark,
}: DirectorVersionStripProps): ReactElement | null {
  const { t } = useTranslation();
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  useEffect(() => {
    if (!selectedId) return;
    itemRefs.current.get(selectedId)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [selectedId, items.length]);

  if (!items.length) return null;

  const border = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const bg = theme.toolbar.panel ?? (isDark ? '#1e1e20' : '#fafaf7');
  const accent = theme.toolbar.accent ?? '#1677ff';

  return (
    <div
      data-wb="version-strip"
      style={{
        height: BAR_H, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 6,
        padding: '0 8px', overflowX: 'auto', overflowY: 'hidden',
        borderTop: `1px solid ${border}`, background: bg, scrollbarWidth: 'thin',
      }}
    >
      <span
        data-ver-label
        style={{ flexShrink: 0, fontSize: 10, color: isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.42)' }}
      >
        {t('director.versionStripLabel', '版本')}
      </span>
      {items.map((it) => {
        const selected = it.id === selectedId;
        const color = STATE_COLOR[it.state](isDark);
        const pending = it.state === 'generating';
        const caption = `#${it.number}${it.seconds ? ` · ${Math.round(it.seconds)}s` : ''}`;
        const label = pending ? t('director.versionGenerating', '生成中') : caption;
        const style: CSSProperties = {
          position: 'relative', flex: `0 0 ${ITEM_W}px`, width: ITEM_W, height: ITEM_H,
          padding: 0, borderRadius: 6, overflow: 'hidden',
          cursor: pending ? 'default' : 'pointer',
          border: `2px solid ${selected ? accent : pending ? color : border}`,
          borderStyle: pending ? 'dashed' : 'solid',
          background: isDark ? '#26262a' : '#e9e9e4',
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
            data-ver-item={it.id}
            data-state={it.state}
            data-selected={selected ? '1' : undefined}
            title={it.hint ? `${caption} · ${it.hint}` : caption}
            onClick={() => { if (!pending) onSelect(it.id); }}
            style={style}
          >
            {it.thumbUrl || it.coverKey ? (
              <ThumbImage
                kind="video"
                storageKey={it.coverKey}
                url={it.thumbUrl}
                width={ITEM_W}
                height={ITEM_H}
                radius={0}
                prefer="thumb"
                title={label}
                icon={<Film size={12} />}
              />
            ) : pending ? (
              <span style={{
                position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 2, color,
              }}>
                <Loader2 size={14} className="wb-spin" />
                <span style={{ fontSize: 9 }}>{label}</span>
              </span>
            ) : null}
            {it.thumbUrl || it.coverKey ? (
              <div
                style={{
                  position: 'absolute', left: 0, right: 0, bottom: 0, padding: '8px 4px 2px',
                  fontSize: 9, lineHeight: 1.2, textAlign: 'left', whiteSpace: 'nowrap',
                  color: '#fff',
                  background: 'linear-gradient(transparent, rgba(0,0,0,0.62))',
                  overflow: 'hidden', textOverflow: 'ellipsis', zIndex: 2,
                }}
              >
                {pending ? `${caption} · ${label}` : caption}
              </div>
            ) : null}
            {pending ? (
              <div style={{
                position: 'absolute', inset: 0, zIndex: 1,
                background: `linear-gradient(100deg, transparent 20%, ${color}33 50%, transparent 80%)`,
                animation: 'wbVerPulse 1.4s ease-in-out infinite',
              }} />
            ) : null}
            {it.state !== 'generating' ? (
              <span
                data-ver-badge={it.state}
                style={{
                  position: 'absolute', top: 3, right: 3, zIndex: 3, width: 7, height: 7, borderRadius: '50%',
                  background: it.state === 'done' ? color : 'transparent',
                  border: `1.5px solid ${color}`,
                }}
              />
            ) : null}
          </button>
        );
      })}
      <style>{'@keyframes wbVerPulse{0%{opacity:.25}50%{opacity:.85}100%{opacity:.25}}@keyframes wbSpin{to{transform:rotate(360deg)}}.wb-spin{animation:wbSpin 1s linear infinite}'}</style>
    </div>
  );
});
