/**
 * useResponsive 单元测试
 *
 * 覆盖各断点边界（768 / 992）以及 resize 后的重新计算。
 * 断点值必须与 styles/huawei-theme.css 里的媒体查询保持一致。
 */

import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useResponsive, MOBILE_MAX_WIDTH, TABLET_MAX_WIDTH } from '../useResponsive';

const setViewport = (width: number) => {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
};

/** 等两帧，让 hook 里的 rAF 合并逻辑跑完 */
const flushFrame = async () => {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  });
};

afterEach(() => {
  setViewport(1024);
});

describe('useResponsive', () => {
  it('断点常量与 CSS 媒体查询对齐', () => {
    expect(MOBILE_MAX_WIDTH).toBe(768);
    expect(TABLET_MAX_WIDTH).toBe(992);
  });

  it.each([
    [320, { isMobile: true, isTablet: false, isCompact: true, isDesktop: false }],
    [767, { isMobile: true, isTablet: false, isCompact: true, isDesktop: false }],
    [768, { isMobile: false, isTablet: true, isCompact: true, isDesktop: false }],
    [991, { isMobile: false, isTablet: true, isCompact: true, isDesktop: false }],
    [992, { isMobile: false, isTablet: false, isCompact: false, isDesktop: true }],
    [1440, { isMobile: false, isTablet: false, isCompact: false, isDesktop: true }],
  ])('宽度 %ipx 时断点判定正确', (width, expected) => {
    setViewport(width);
    const { result } = renderHook(() => useResponsive());
    expect(result.current.width).toBe(width);
    expect(result.current).toMatchObject(expected);
  });

  it('窗口尺寸变化后重新计算', async () => {
    setViewport(1440);
    const { result } = renderHook(() => useResponsive());
    expect(result.current.isDesktop).toBe(true);

    setViewport(390);
    act(() => { window.dispatchEvent(new Event('resize')); });
    await flushFrame();

    expect(result.current.isMobile).toBe(true);
    expect(result.current.width).toBe(390);
  });

  it('旋转屏幕（orientationchange）同样触发重算', async () => {
    setViewport(390);
    const { result } = renderHook(() => useResponsive());
    expect(result.current.isMobile).toBe(true);

    setViewport(844);
    act(() => { window.dispatchEvent(new Event('orientationchange')); });
    await flushFrame();

    expect(result.current.isTablet).toBe(true);
  });
});
