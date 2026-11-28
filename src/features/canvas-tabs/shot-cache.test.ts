/**
 * 片段缓存（前端）回归：合并 MCP 版本、切换当前缓存、删除版本。
 *
 * 验收对应：切换第 2 段的缓存版本后，第 3 段重生成使用新 guide —— 前提是版本里的 guide
 * 必须原样留在 shot.cache.versions 里，不能被 media 投影或本地落盘覆盖掉。
 */
import { describe, expect, it } from 'vitest';
import type { WorkbenchShot, WorkbenchShotVersion } from '@/features/canvas-nodes/storyboard/workbench-types.js';
import {
  beginShotSubmission,
  deleteShotVersion,
  expireStaleSubmissions,
  failShotSubmission,
  mergeShotVersion,
  pendingVersionId,
  reconcileShotSubmissions,
  selectedShotVersion,
  selectShotVersion,
  shotVersions,
} from './shot-cache.js';

/** 版本字面量（status 默认 done，测试只关心 id/storageKey/guide） */
const version = (v: Omit<WorkbenchShotVersion, 'status'>): WorkbenchShotVersion => ({ status: 'done', ...v });

function shot(extra: Partial<WorkbenchShot> = {}): WorkbenchShot {
  return {
    id: 's1',
    number: 1,
    description: '',
    shotType: '',
    duration: 5,
    imagePrompt: '提示词',
    videoPrompt: '',
    status: 'pending',
    clipState: 'placeholder',
    references: [],
    paramValues: {},
    ...extra,
  };
}

describe('片段缓存版本', () => {
  it('合并 MCP 版本后自动成为当前缓存，media 是它的投影', () => {
    const s = shot();
    const patch = mergeShotVersion(s, version({
      id: 'ver_1',
      storageKey: 'cas:video1.mp4',
      previewKey: 'image:assets/p/tasks/t1-preview-0.webp',
      guide: { id: 'gd_aaa1111', frames: 22 },
      prompt: '第一版提示词',
      createdAt: '2026-11-15T01:00:00.000Z',
    }));
    const next = { ...s, ...patch } as WorkbenchShot;
    expect(next.cache?.selectedVersionId).toBe('ver_1');
    expect(next.media?.storageKey).toBe('cas:video1.mp4');
    expect(next.media?.guide?.id).toBe('gd_aaa1111');
    expect(next.firstFrameKey).toContain('preview-0');
    expect(next.status).toBe('done');
    expect(next.clipState).toBe('completed');
  });

  it('同一版本重复合并幂等（刷新/多开重复回调不产生重复版本）', () => {
    const s = shot();
    const version1 = version({
      id: 'ver_1', storageKey: 'cas:video1.mp4', guide: { id: 'gd_aaa1111' },
      prompt: 'p', createdAt: '2026-11-15T01:00:00.000Z',
    });
    const once = { ...s, ...mergeShotVersion(s, version1) } as WorkbenchShot;
    const twice = { ...once, ...mergeShotVersion(once, version1) } as WorkbenchShot;
    expect(shotVersions(twice)).toHaveLength(1);
  });

  it('切换当前缓存 → media/guide 跟着换；删除当前版本 → 回退到剩余最新版本', () => {
    let s = shot();
    const v1 = version({ id: 'ver_1', storageKey: 'cas:v1.mp4', guide: { id: 'gd_aaa1111' }, prompt: 'p1', createdAt: '2026-11-15T01:00:00.000Z' });
    const v2 = version({ id: 'ver_2', storageKey: 'cas:v2.mp4', guide: { id: 'gd_bbb2222' }, prompt: 'p2', createdAt: '2026-11-15T02:00:00.000Z' });
    s = { ...s, ...mergeShotVersion(s, v1) } as WorkbenchShot;
    s = { ...s, ...mergeShotVersion(s, v2) } as WorkbenchShot;
    expect(selectedShotVersion(s)?.id).toBe('ver_2');

    const back = selectShotVersion(s, 'ver_1');
    expect(back).not.toBeNull();
    const s2 = { ...s, ...back } as WorkbenchShot;
    expect(selectedShotVersion(s2)?.guide?.id).toBe('gd_aaa1111');
    expect(s2.media?.storageKey).toBe('cas:v1.mp4');

    const del = deleteShotVersion(s2, 'ver_1');
    const s3 = { ...s2, ...del } as WorkbenchShot;
    expect(selectedShotVersion(s3)?.id).toBe('ver_2');
    expect(s3.media?.storageKey).toBe('cas:v2.mp4');

    const del2 = deleteShotVersion(s3, 'ver_2');
    const s4 = { ...s3, ...del2 } as WorkbenchShot;
    expect(shotVersions(s4)).toHaveLength(0);
    expect(s4.media).toBeUndefined();
    expect(s4.status).toBe('pending');
    expect(s4.clipState).toBe('placeholder');
  });

  it('存量只有 media 的片段也能读出版本（legacy），合并新版本时并入 versions', () => {
    const s = shot({
      status: 'done',
      clipState: 'completed',
      media: { storageKey: 'cas:old.mp4', guide: { id: 'gd_legacy4444' }, source: 'generated', createdAt: '2026-11-01T00:00:00.000Z' },
    });
    expect(shotVersions(s)).toHaveLength(1);
    const merged = { ...s, ...mergeShotVersion(s, version({ id: 'ver_new', storageKey: 'cas:new.mp4', guide: { id: 'gd_new5555' }, prompt: 'p', createdAt: '2026-11-15T03:00:00.000Z' })) } as WorkbenchShot;
    expect(shotVersions(merged)).toHaveLength(2);
    expect(merged.cache?.versions.some((v) => v.id === 'ver-legacy-s1')).toBe(true);
  });

  it('切历史版本复原当时的提交现场：提示词、参考槽挂载、引导', () => {
    let s = shot({
      imagePrompt: '现在的提示词',
      references: [{ id: 'r-keep', kind: 'image', title: '长老', storageKey: 'cas:elder.png', slotNo: 1 }],
      guide: { id: 'gd_now' },
    });
    const v1 = version({
      id: 'ver_1',
      storageKey: 'cas:v1.mp4',
      prompt: '# 第一版\n\n营地全景',
      referenceKeys: ['cas:elder.png', 'cas:baby.png'],
      guide: { id: 'gd_old' },
      createdAt: '2026-11-15T01:00:00.000Z',
    });
    s = { ...s, ...mergeShotVersion(s, v1) } as WorkbenchShot;
    s = { ...s, imagePrompt: '现在的提示词', references: [{ id: 'r-keep', kind: 'image', title: '长老', storageKey: 'cas:elder.png', slotNo: 1 }], guide: { id: 'gd_now' } } as WorkbenchShot;

    const patch = selectShotVersion(s, 'ver_1')!;
    const next = { ...s, ...patch } as WorkbenchShot;
    expect(next.imagePrompt).toBe('# 第一版\n\n营地全景');
    expect(next.guide?.id).toBe('gd_old');
    expect(next.references?.map((r) => r.storageKey)).toEqual(['cas:elder.png', 'cas:baby.png']);
    // 快照里有、现已摘下的槽位补占位，不丢挂载
    expect(next.references?.[1]?.title).toBe('baby.png');
    // 原有槽位元数据原样保留
    expect(next.references?.[0]?.title).toBe('长老');
  });

  it('切版本复原引导：同一条引导保留预览来源，不再报「资产无存储键」', () => {
    const s = shot({
      guide: { id: 'gd_same', frames: 22, title: '片段视频', storageKey: 'cas:prev.mp4', url: 'http://x/prev.mp4' },
      media: { storageKey: 'cas:cur.mp4', source: 'generated', createdAt: '2026-11-15T02:00:00.000Z' },
    });
    const merged = {
      ...s,
      ...mergeShotVersion(s, version({
        id: 'ver_1',
        storageKey: 'cas:v1.mp4',
        guide: { id: 'gd_same', frames: 22, sha256: 'abc' },
        createdAt: '2026-11-15T01:00:00.000Z',
      })),
    } as WorkbenchShot;
    const next = { ...merged, ...selectShotVersion(merged, 'ver_1') } as WorkbenchShot;
    expect(next.guide?.id).toBe('gd_same');
    expect(next.guide?.storageKey).toBe('cas:prev.mp4');
    expect(next.guide?.title).toBe('片段视频');
  });

  it('切到另一条引导：预览回落到该版本产物，不沿用别的视频', () => {
    const s = shot({
      guide: { id: 'gd_a', frames: 22, storageKey: 'cas:a.mp4', url: 'http://x/a.mp4' },
      media: { storageKey: 'cas:cur.mp4', source: 'generated', createdAt: '2026-11-15T02:00:00.000Z' },
    });
    const merged = {
      ...s,
      ...mergeShotVersion(s, version({
        id: 'ver_2',
        storageKey: 'cas:v2.mp4',
        guide: { id: 'gd_b', frames: 22 },
        createdAt: '2026-11-15T01:00:00.000Z',
      })),
    } as WorkbenchShot;
    const next = { ...merged, ...selectShotVersion(merged, 'ver_2') } as WorkbenchShot;
    expect(next.guide?.id).toBe('gd_b');
    expect(next.guide?.storageKey).toBe('cas:v2.mp4');
    expect(next.guide?.url).toBeUndefined();
  });

  it('切版本不动没有快照信息的输入（存量版本不猜）', () => {
    const s = shot({
      imagePrompt: '我的编辑',
      references: [{ id: 'r1', kind: 'image', title: '长老', storageKey: 'cas:elder.png' }],
    });
    const merged = { ...s, ...mergeShotVersion(s, version({ id: 'ver_old', storageKey: 'cas:old.mp4', createdAt: '2026-11-10T00:00:00.000Z' })) } as WorkbenchShot;
    const next = { ...merged, ...selectShotVersion(merged, 'ver_old') } as WorkbenchShot;
    expect(next.imagePrompt).toBe('我的编辑');
    expect(next.references?.map((r) => r.storageKey)).toEqual(['cas:elder.png']);
  });
});

describe('提交快照（C-09）', () => {
  const TASK = 'tsk_web_abc123_zz9';

  it('提交即建 generating 占位版本：冻结提交时提示词，不动 media / 选中版本', () => {
    const s = shot();
    const patch = beginShotSubmission(s, {
      taskId: TASK,
      prompt: '提交时的提示词',
      params: { width: 768, height: 1376, steps: 12 },
      referenceKeys: ['cas:ref1.png'],
      guideFrames: 22,
      createdAt: '2026-11-29T01:00:00.000Z',
    });
    expect(patch).not.toBeNull();
    const next = { ...s, ...patch } as WorkbenchShot;
    const pending = shotVersions(next).find((v) => v.id === pendingVersionId(TASK));
    expect(pending?.status).toBe('generating');
    expect(pending?.prompt).toBe('提交时的提示词');
    expect(pending?.referenceKeys).toEqual(['cas:ref1.png']);
    expect(pending?.guideFrames).toBe(22);
    // 占位版本不投影成 media、不抢选中
    expect(next.media).toBeUndefined();
    expect(next.cache?.selectedVersionId).toBe('');
  });

  it('同 taskId 重复提交幂等；换 taskId 再提交 = 两条并存（每次提交一条快照）', () => {
    let s = shot();
    s = { ...s, ...beginShotSubmission(s, { taskId: TASK, prompt: 'p1' }) } as WorkbenchShot;
    const again = beginShotSubmission(s, { taskId: TASK, prompt: 'p1' });
    expect(again).toBeNull();
    s = { ...s, ...beginShotSubmission(s, { taskId: 'tsk_web_def456_yy8', prompt: 'p2' }) } as WorkbenchShot;
    expect(shotVersions(s).filter((v) => v.status === 'generating')).toHaveLength(2);
    expect(shotVersions(s).map((v) => v.prompt)).toEqual(['p1', 'p2']);
  });

  it('回写真实版本（同 taskId）时占位版本自动回收，只留一条', () => {
    let s = shot();
    s = { ...s, ...beginShotSubmission(s, { taskId: TASK, prompt: '提交时的提示词' }) } as WorkbenchShot;
    const delivered = version({
      id: `ver_${TASK}_1`,
      storageKey: 'cas:done.mp4',
      prompt: '提交时的提示词',
      createdAt: '2026-11-29T01:10:00.000Z',
    });
    s = { ...s, ...mergeShotVersion(s, delivered) } as WorkbenchShot;
    expect(shotVersions(s)).toHaveLength(1);
    expect(selectedShotVersion(s)?.id).toBe(`ver_${TASK}_1`);
    expect(selectedShotVersion(s)?.storageKey).toBe('cas:done.mp4');
  });

  it('提交失败：占位版本转 failed 并留错误原因，提示词仍然可查', () => {
    let s = shot();
    s = { ...s, ...beginShotSubmission(s, { taskId: TASK, prompt: '会失败的提示词' }) } as WorkbenchShot;
    const patch = failShotSubmission(s, TASK, '连接超时');
    const next = { ...s, ...patch } as WorkbenchShot;
    const failed = shotVersions(next)[0]!;
    expect(failed.status).toBe('failed');
    expect(failed.error).toBe('连接超时');
    expect(failed.prompt).toBe('会失败的提示词');
    // 失败之后重新提交同 taskId 不再新建（幂等），换新 taskId 才是新快照
    expect(beginShotSubmission(next, { taskId: TASK, prompt: 'x' })).toBeNull();
  });

  it('reconcile 兜底清理：手工灌入的占位版本，在真实版本出现后被回收', () => {
    const s = shot({
      cache: {
        selectedVersionId: 'ver-legacy-x',
        versions: [
          version({ id: `ver_${TASK}_1`, storageKey: 'cas:done.mp4', prompt: 'p', createdAt: '2026-11-29T01:10:00.000Z' }),
          {
            id: `ver_pending_${TASK}`,
            storageKey: '',
            prompt: 'p',
            createdAt: '2026-11-29T01:00:00.000Z',
            status: 'generating',
            taskId: TASK,
            source: 'web-submit',
          },
        ],
      },
    });
    const patch = reconcileShotSubmissions(s);
    expect(patch).not.toBeNull();
    const next = { ...s, ...patch } as WorkbenchShot;
    expect(shotVersions(next).map((v) => v.id)).toEqual([`ver_${TASK}_1`]);
    expect(reconcileShotSubmissions(next)).toBeNull();
  });
});

describe('过期占位回收（C-09 P4）', () => {
  const TASK = 'tsk_web_stale_1';
  const pending = (createdAt: string) => ({
    id: `ver_pending_${TASK}`,
    storageKey: '',
    prompt: '跑了一半的提示词',
    createdAt,
    status: 'generating' as const,
    taskId: TASK,
    source: 'web-submit' as const,
  });

  it('超过时限的 generating 占位标 failed，提示词保留', () => {
    const s = shot({ cache: { selectedVersionId: '', versions: [pending('2026-11-29T00:00:00.000Z')] } });
    const now = Date.parse('2026-11-29T08:00:00.000Z');
    const patch = expireStaleSubmissions(s, 6 * 60 * 60 * 1000, now);
    expect(patch).not.toBeNull();
    const next = { ...s, ...patch } as WorkbenchShot;
    expect(shotVersions(next)[0]!.status).toBe('failed');
    expect(shotVersions(next)[0]!.prompt).toBe('跑了一半的提示词');
  });

  it('还在时限内的占位不动；已完成的版本永不被改', () => {
    const s = shot({
      cache: {
        selectedVersionId: 'ver_a',
        versions: [
          version({ id: 'ver_a', storageKey: 'cas:a', prompt: 'p', createdAt: '2026-11-29T00:00:00.000Z' }),
          pending('2026-11-29T07:30:00.000Z'),
        ],
      },
    });
    const now = Date.parse('2026-11-29T08:00:00.000Z');
    expect(expireStaleSubmissions(s, 6 * 60 * 60 * 1000, now)).toBeNull();
  });
});
