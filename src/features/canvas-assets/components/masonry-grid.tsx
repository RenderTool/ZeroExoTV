/**
 * 瀑布流容器（2026-11-28）：列宽自适应，卡片高度由内容决定。
 *
 * 用法：把每条渲染成等宽卡片（本身高度按素材真实比例撑开），
 * 容器负责按「最矮列优先」分列，不改变条目顺序语义。
 */

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { distributeMasonry, masonryColumnCount, type MasonryEstimate } from '../masonry.js';

export interface MasonryGridProps<T> {
  items: readonly T[];
  /** 单列最小宽度（抽屉默认 220，卡片再窄就看不清竖屏视频） */
  minColumnWidth?: number;
  /** 保底列数（抽屉窄于 2 列宽时仍按 2 列排，避免一张竖屏卡占满整屏、高度过高） */
  minColumns?: number;
  gap?: number;
  /** 每条的高度估算（相对单位；只影响分配到哪一列） */
  estimate: MasonryEstimate<T>;
  renderItem: (item: T, index: number) => ReactNode;
  getKey: (item: T, index: number) => string;
  testId?: string;
  style?: React.CSSProperties;
}

export function MasonryGrid<T>({
  items,
  minColumnWidth = 220,
  minColumns = 1,
  gap = 12,
  estimate,
  renderItem,
  getKey,
  testId = 'masonry',
  style,
}: MasonryGridProps<T>): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width ?? 0;
      if (next > 0) setWidth(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ResizeObserver 不可用（jsdom / 老浏览器）时按保底列数兜底，别退化成单列长条
  const columns = width > 0 ? masonryColumnCount(width, minColumnWidth, gap, minColumns) : Math.max(2, minColumns);
  const buckets = useMemo(
    () => distributeMasonry(items, columns, estimate),
    [items, columns, estimate],
  );

  return (
    <div ref={ref} data-masonry={testId} style={{ display: 'flex', alignItems: 'flex-start', gap, ...style }}>
      {buckets.map((bucket, columnIndex) => (
        <div
          key={columnIndex}
          data-masonry-column={columnIndex}
          style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap }}
        >
          {bucket.map((item, i) => (
            <div key={getKey(item, i)} style={{ width: '100%' }}>
              {renderItem(item, i)}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
