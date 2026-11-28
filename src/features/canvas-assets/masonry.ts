/**
 * 瀑布流（masonry）纯布局算法 + 组件（2026-11-28 用户口径）
 *
 * 为什么不用 CSS columns：columns 是「先填满第一列再填第二列」，历史按片段/时间排序时
 * 会让第 1 段沉到列底、第 4 段跑到列顶，用户找不到顺序。
 * 这里用「逐个放到当前最矮的列」——阅读顺序基本保持从左到右，同时高度按素材真实比例错落。
 */

/** 每张卡的估算高度（相对单位，通常 = 1 / 宽高比 + 信息区占比） */
export type MasonryEstimate<T> = (item: T, index: number) => number;

/**
 * 把条目按「最矮列优先」分到 columns 个桶里。
 * columns ≤ 1 时原样返回一桶；条目为空返回空桶数组（保持列壳以便出现空态）。
 */
export function distributeMasonry<T>(
  items: readonly T[],
  columns: number,
  estimate: MasonryEstimate<T>,
): T[][] {
  const cols = Math.max(1, Math.floor(columns));
  const buckets: T[][] = Array.from({ length: cols }, () => []);
  const heights = new Array<number>(cols).fill(0);
  items.forEach((item, index) => {
    let target = 0;
    for (let i = 1; i < cols; i += 1) {
      if (heights[i]! < heights[target]!) target = i;
    }
    buckets[target]!.push(item);
    heights[target]! += Math.max(0.15, estimate(item, index));
  });
  return buckets;
}

/** 单列再窄也不能少于这个宽度（保证竖屏卡还看得清是哪一段） */
const MIN_READABLE_COLUMN = 120;

/** 按容器宽度算列数：列宽不低于 minColumnWidth。
 *  minColumns = 保底列数：抽屉只有 380 宽时按 minColumnWidth=200 只算出 1 列，
 *  一张 9:16 卡就占满整屏（2026-11-29 用户反馈「视频会不会太大了」）——
 *  这时只要每列还有 MIN_READABLE_COLUMN 宽，就按保底列数排，把卡压回去。 */
export function masonryColumnCount(width: number, minColumnWidth: number, gap: number, minColumns = 1): number {
  if (!Number.isFinite(width) || width <= 0) return 1;
  const usable = Math.max(0, width);
  const byMin = Math.max(1, Math.floor((usable + gap) / (Math.max(1, minColumnWidth) + gap)));
  if (byMin >= minColumns) return byMin;
  const fit = Math.max(1, Math.floor((usable + gap) / (MIN_READABLE_COLUMN + gap)));
  return Math.max(byMin, Math.min(minColumns, fit));
}
