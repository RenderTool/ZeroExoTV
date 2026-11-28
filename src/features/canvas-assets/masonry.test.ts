/**
 * 瀑布流分列算法测试（2026-11-28）
 * 口径：最矮列优先 → 阅读顺序基本保持从左到右；高度按素材真实比例错落。
 */

import { describe, expect, it } from 'vitest';
import { distributeMasonry, masonryColumnCount } from './masonry.js';

describe('distributeMasonry', () => {
  it('等高分列：逐条轮转，不打乱顺序语义', () => {
    const items = ['a', 'b', 'c', 'd'];
    const buckets = distributeMasonry(items, 2, () => 1);
    expect(buckets).toEqual([['a', 'c'], ['b', 'd']]);
  });

  it('竖屏卡（高）之后，下一条落到另一列', () => {
    const items = [
      { id: 'tall', h: 3 }, // 0.33 比例 → 高
      { id: 'short', h: 0.6 },
      { id: 'next', h: 2 },
    ];
    const buckets = distributeMasonry(items, 2, (x) => x.h);
    expect(buckets[0]!.map((x) => x.id)).toEqual(['tall']);
    expect(buckets[1]!.map((x) => x.id)).toEqual(['short', 'next']);
  });

  it('单列 / 非法列数 → 一列原序', () => {
    expect(distributeMasonry([1, 2, 3], 1, () => 1)).toEqual([[1, 2, 3]]);
    expect(distributeMasonry([1, 2], 0, () => 1)).toEqual([[1, 2]]);
  });

  it('空列表 → 保持列壳（渲染空态用）', () => {
    expect(distributeMasonry([], 2, () => 1)).toEqual([[], []]);
  });

  it('零高度估算不产生除零/NaN（最少按 0.15 计）', () => {
    const buckets = distributeMasonry(['a', 'b'], 2, () => 0);
    expect(buckets).toEqual([['a'], ['b']]);
  });
});

describe('masonryColumnCount', () => {
  it('宽度够两列 → 2；够三列 → 3', () => {
    expect(masonryColumnCount(500, 200, 12)).toBe(2);
    expect(masonryColumnCount(660, 200, 12)).toBe(3);
  });

  it('窄容器至少一列；宽度未知按一列', () => {
    expect(masonryColumnCount(180, 200, 12)).toBe(1);
    expect(masonryColumnCount(0, 200, 12)).toBe(1);
    expect(masonryColumnCount(Number.NaN, 200, 12)).toBe(1);
  });

  it('保底列数：抽屉 380 宽不够 2×200 时仍排 2 列（一张竖屏卡不占满整屏）', () => {
    expect(masonryColumnCount(380, 200, 14, 2)).toBe(2);
    // 每列已低于可读宽度（120）时不再硬塞，退回按最小列宽算出的列数
    expect(masonryColumnCount(150, 200, 14, 2)).toBe(1);
  });
});
