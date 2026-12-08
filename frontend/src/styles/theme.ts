/** 设计 token — 现代数据控制台风格
 *
 * 基准（Phase 1 改版）：
 *   正文 14px（原 12px），标题 24px，指标数字 32px
 *   圆角 8~10px（原 2px），卡片去边框、改柔和双层阴影
 *   背景 #F5F7FB，正文 #101828，导航深蓝黑 #141A26
 *   主色沿用 #5E7CE0，保持与华为云控制台的连续性
 *
 * 说明：颜色不再散落在各页面的硬编码里，统一从这里的 token 与
 * styles/huawei-theme.css 的 CSS 变量取。
 */

import type { ThemeConfig } from 'antd';

/* ── 基础色板 ── */
export const COLORS = {
  primary: '#5E7CE0',
  primaryHover: '#4C68D7',
  success: '#12B76A',
  warning: '#F79009',
  error: '#F04438',
  bgLayout: '#F5F7FB',
  bgContainer: '#FFFFFF',
  bgSubtle: '#F7F9FC',
  navBg: '#141A26',
  navBgDeep: '#0F1420',
  text: '#101828',
  textSecondary: '#475467',
  textTertiary: '#98A2B3',
  border: '#EAECF0',
  borderStrong: '#D0D5DD',
} as const;

export const SHADOWS = {
  card: '0 1px 2px rgba(16,24,40,0.06), 0 4px 12px rgba(16,24,40,0.04)',
  cardHover: '0 2px 4px rgba(16,24,40,0.08), 0 12px 28px rgba(16,24,40,0.10)',
  popover: '0 12px 32px rgba(16,24,40,0.14)',
} as const;

const FONT_FAMILY =
  '"HarmonyOS Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", Arial, sans-serif';

export const huaweiTheme: ThemeConfig = {
  token: {
    colorPrimary: COLORS.primary,
    colorSuccess: COLORS.success,
    colorWarning: COLORS.warning,
    colorError: COLORS.error,
    colorInfo: COLORS.primary,

    fontFamily: FONT_FAMILY,
    fontSize: 14,
    fontSizeSM: 12,
    fontSizeLG: 16,
    lineHeight: 1.6,

    borderRadius: 8,
    borderRadiusSM: 6,
    borderRadiusLG: 10,
    controlHeight: 34,

    colorBgLayout: COLORS.bgLayout,
    colorBgContainer: COLORS.bgContainer,
    colorBorder: COLORS.borderStrong,
    colorBorderSecondary: COLORS.border,
    colorText: COLORS.text,
    colorTextSecondary: COLORS.textSecondary,
    colorTextTertiary: COLORS.textTertiary,
    colorTextQuaternary: '#C3C8D2',
    wireframe: false,

    boxShadow: SHADOWS.card,
    boxShadowSecondary: SHADOWS.popover,
  },
  components: {
    Layout: {
      headerBg: COLORS.navBg,
      siderBg: COLORS.navBg,
      bodyBg: COLORS.bgLayout,
      headerHeight: 52,
      triggerBg: COLORS.navBg,
      triggerColor: COLORS.textTertiary,
    },
    Menu: {
      darkItemBg: COLORS.navBg,
      darkSubMenuItemBg: COLORS.navBgDeep,
      darkItemColor: COLORS.textTertiary,
      darkItemSelectedBg: COLORS.primary,
      darkItemSelectedColor: '#FFFFFF',
      darkItemHoverBg: 'rgba(255,255,255,0.08)',
      itemHeight: 42,
      itemMarginInline: 8,
      itemBorderRadius: 6,
      iconSize: 16,
    },
    Card: {
      paddingLG: 20,
      borderRadiusLG: 10,
      headerFontSize: 15,
      headerHeight: 48,
    },
    Table: {
      headerBg: COLORS.bgSubtle,
      headerColor: COLORS.textSecondary,
      headerSplitColor: 'transparent',
      rowHoverBg: '#F5F7FF',
      borderColor: '#EEF0F4',
      cellPaddingBlock: 12,
      cellPaddingInline: 10,
      cellPaddingBlockSM: 10,
      cellPaddingInlineSM: 10,
      headerBorderRadius: 10,
    },
    Button: {
      borderRadius: 6,
      controlHeight: 34,
      defaultShadow: 'none',
      primaryShadow: '0 1px 2px rgba(94,124,224,0.24)',
      defaultBorderColor: COLORS.borderStrong,
    },
    Input: {
      borderRadius: 6,
      controlHeight: 34,
      activeShadow: '0 0 0 3px rgba(94,124,224,0.12)',
    },
    Select: {
      borderRadius: 6,
      controlHeight: 34,
    },
    DatePicker: {
      borderRadius: 6,
      controlHeight: 34,
    },
    Tag: {
      borderRadiusSM: 4,
      defaultBg: COLORS.bgSubtle,
      defaultColor: COLORS.textSecondary,
    },
    Form: {
      labelColor: COLORS.textSecondary,
      labelFontSize: 13,
      itemMarginBottom: 18,
      verticalLabelPadding: '0 0 6px',
    },
    Tabs: {
      inkBarColor: COLORS.primary,
      itemSelectedColor: COLORS.primary,
      itemHoverColor: COLORS.primaryHover,
      titleFontSize: 14,
    },
    Pagination: {
      itemActiveBg: COLORS.primary,
      borderRadius: 6,
    },
    Statistic: {
      contentFontSize: 32,
      titleFontSize: 13,
    },
    Modal: {
      borderRadiusLG: 12,
      titleFontSize: 16,
    },
  },
};

/** ECharts 数据色板 — 主色系 6 + 对比色 4，替代原来的 15 色循环 */
export const HUAWEI_CHART_COLORS = [
  '#5E7CE0', '#12B76A', '#F79009', '#7A5AF8', '#06AED4', '#EE46BC',
  '#F04438', '#66C61C', '#2E90FA', '#EAAA08',
];

/** ECharts 全局样式 */
export const HUAWEI_CHART_STYLE = {
  textStyle: { fontFamily: FONT_FAMILY },
  axisLine: { lineStyle: { color: 'transparent' } },
  splitLine: { lineStyle: { color: 'rgba(16,24,40,0.06)', type: 'dashed' as const } },
};

/** 控件背景色 */
export const HUAWEI_BG_COLORS = {
  controlDefault: '#F7F9FC',
  controlHover: '#EEF2FF',
  container: '#F7F9FC',
  cardHover: '#F5F7FF',
};
