/**
 * watcher 外部变更监听测试（vitest fake timers + 注入假指纹）
 * 覆盖：指纹变化→回调一次（去抖合并）、focus 立即对账、未授权不启动、stop 幂等。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// fs.js 全量 mock：isAuthorized 可控（默认授权），fingerprint 不会被触达（测试注入假指纹）
const h = vi.hoisted(() => ({ authorized: true }));
vi.mock('./fs.js', () => ({
  fingerprint: vi.fn(async () => 'absent'),
  isAuthorized: async () => h.authorized,
}));

import {
  PROJECTS_LIST_PATH,
  setWatchTarget,
  startExternalWatcher,
  stopExternalWatcher,
} from './watcher.js';

const TARGET = 'p-watch';
const SCRIPT_PATH = `projects/${TARGET}/entities/script.json`;

/** 可控假指纹表：path → 'size:mtime'；改值即模拟外部写盘 */
const fps = new Map<string, string>();
const fpMock = vi.fn(async (p: string) => fps.get(p) ?? 'absent');

let changes: string[][] = [];

function seed(paths: string[], value: string): void {
  for (const p of paths) fps.set(p, value);
}

describe('watcher 外部变更监听', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    h.authorized = true;
    fps.clear();
    fpMock.mockClear();
    changes = [];
    seed([PROJECTS_LIST_PATH, SCRIPT_PATH], '100:1000');
  });

  afterEach(() => {
    stopExternalWatcher();
    vi.useRealTimers();
  });

  it('指纹变化 → 去抖后回调一次；指纹不再变则不再回调', async () => {
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    await vi.advanceTimersByTimeAsync(0); // 启动 + 首轮建基线（不报变更）
    expect(changes).toHaveLength(0);

    fps.set(SCRIPT_PATH, '200:2000'); // 外部（MCP）写盘
    await vi.advanceTimersByTimeAsync(2500); // 下一轮轮询发现变更 → 进入 5s 合并窗口
    await vi.advanceTimersByTimeAsync(5000); // 窗口结束 → 回调一次
    expect(changes).toEqual([[SCRIPT_PATH]]);

    // 指纹未再变：长时间推进也不产生新回调
    await vi.advanceTimersByTimeAsync(30000);
    expect(changes).toHaveLength(1);
  });

  it('5s 去抖窗口内同一文件多次变更 → 合并为一次回调', async () => {
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    await vi.advanceTimersByTimeAsync(0);

    fps.set(SCRIPT_PATH, '200:2000');
    await vi.advanceTimersByTimeAsync(2500); // 第一轮发现变更，窗口开
    fps.set(SCRIPT_PATH, '300:3000');
    await vi.advanceTimersByTimeAsync(2500); // 第二轮再变，pending 去重合并
    await vi.advanceTimersByTimeAsync(5000); // 窗口结束
    expect(changes).toEqual([[SCRIPT_PATH]]);

    fps.set(PROJECTS_LIST_PATH, '500:5000'); // 窗口外的下一次变更开新窗口
    await vi.advanceTimersByTimeAsync(2500);
    await vi.advanceTimersByTimeAsync(5000);
    expect(changes).toHaveLength(2);
    expect(changes[1]).toEqual([PROJECTS_LIST_PATH]);
  });

  it('window focus 立即对账（不等下一轮轮询）', async () => {
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    await vi.advanceTimersByTimeAsync(0);

    fps.set(SCRIPT_PATH, '200:2000');
    window.dispatchEvent(new Event('focus')); // 不推进 interval，直接触发
    await vi.advanceTimersByTimeAsync(0); // 等对账 async 完成
    await vi.advanceTimersByTimeAsync(5000); // 去抖窗口结束
    expect(changes).toEqual([[SCRIPT_PATH]]);
  });

  it('visibilitychange 恢复可见立即对账', async () => {
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    await vi.advanceTimersByTimeAsync(0);

    fps.set(PROJECTS_LIST_PATH, '500:5000');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(changes).toEqual([[PROJECTS_LIST_PATH]]);
  });

  it('stopExternalWatcher 幂等；停止后 focus/轮询不再产生回调', async () => {
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    await vi.advanceTimersByTimeAsync(0);

    stopExternalWatcher();
    stopExternalWatcher(); // 重复 stop 不抛错

    fps.set(SCRIPT_PATH, '200:2000');
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(60000);
    expect(changes).toHaveLength(0);
  });

  it('目录未授权时不启动（轮询/focus 均无回调）', async () => {
    h.authorized = false;
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    fps.set(SCRIPT_PATH, '200:2000');
    await vi.advanceTimersByTimeAsync(60000);
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(60000);
    expect(changes).toHaveLength(0);
    expect(fpMock).not.toHaveBeenCalled();
  });

  it('setWatchTarget 切换项目：新目标首轮只建基线不误报', async () => {
    startExternalWatcher({ target: TARGET, fingerprintImpl: fpMock, onExternalChange: (ps) => changes.push(ps) });
    await vi.advanceTimersByTimeAsync(0);

    setWatchTarget('p-other');
    const otherScript = 'projects/p-other/entities/script.json';
    seed([otherScript], '9:9');
    await vi.advanceTimersByTimeAsync(2500); // 新目标首轮：建基线，不报
    await vi.advanceTimersByTimeAsync(5000);
    expect(changes).toHaveLength(0);

    fps.set(otherScript, '10:10'); // 新目标真实变更
    await vi.advanceTimersByTimeAsync(2500);
    await vi.advanceTimersByTimeAsync(5000);
    expect(changes).toEqual([[otherScript]]);
  });
});
