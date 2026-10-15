/** 响应式断点 Hook
 *
 * 与 Ant Design 5 的 xs/sm/md/lg 断点对齐:
 *   mobile  < 768px   — 手机（侧边栏改为抽屉）
 *   tablet  < 992px   — 平板（侧边栏可收起，表格列精简）
 *   desktop >= 992px  — 桌面（当前华为云控制台布局）
 *
 * 使用 matchMedia 而非 antd Grid.useBreakpoint，避免为布局订阅额外 context，
 * 也让断点值集中在这里一处维护。
 */

import { useEffect, useState } from 'react';

export const MOBILE_MAX_WIDTH = 768;
export const TABLET_MAX_WIDTH = 992;

export interface ResponsiveInfo {
  /** 当前视口宽度（px） */
  width: number;
  /** < 768px */
  isMobile: boolean;
  /** 768px ~ 991px */
  isTablet: boolean;
  /** < 992px，即移动端 + 平板 */
  isCompact: boolean;
  /** >= 992px */
  isDesktop: boolean;
}

function readWidth(): number {
  if (typeof window === 'undefined') return TABLET_MAX_WIDTH;
  return window.innerWidth;
}

function buildInfo(width: number): ResponsiveInfo {
  const isMobile = width < MOBILE_MAX_WIDTH;
  const isTablet = !isMobile && width < TABLET_MAX_WIDTH;
  return {
    width,
    isMobile,
    isTablet,
    isCompact: isMobile || isTablet,
    isDesktop: !isMobile && !isTablet,
  };
}

export function useResponsive(): ResponsiveInfo {
  const [info, setInfo] = useState<ResponsiveInfo>(() => buildInfo(readWidth()));

  useEffect(() => {
    let frame = 0;
    const handleResize = () => {
      // resize 在移动端滚动时也会高频触发，用 rAF 合并到每帧一次
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        setInfo(buildInfo(readWidth()));
      });
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    // 挂载时同步一次，SSR / 首屏尺寸可能与初始值不同
    handleResize();
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  return info;
}

export default useResponsive;
