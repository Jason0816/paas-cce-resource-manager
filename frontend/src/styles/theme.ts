/** 华为云控制台风格 — Ant Design 5 ConfigProvider 主题配置 */

import type { ThemeConfig } from 'antd';

export const huaweiTheme: ThemeConfig = {
  token: {
    colorPrimary: '#1476FF',
    colorSuccess: '#389E0D',
    colorWarning: '#FA8C16',
    colorError: '#DE504E',
    colorInfo: '#1476FF',
    borderRadius: 2,
    fontFamily: '"PingFang SC", "Microsoft YaHei", "Helvetica Neue", sans-serif',
    colorBgContainer: '#FFFFFF',
    colorBgLayout: '#F5F7FA',
    colorBorderSecondary: '#E8E8E8',
    colorText: '#303133',
    colorTextSecondary: '#8C8C8C',
    fontSize: 14,
    lineHeight: 1.5715,
  },
  components: {
    Menu: {
      darkItemBg: '#1A1A1A',
      darkItemColor: '#C8D0DC',
      darkItemSelectedBg: '#1476FF',
      darkItemSelectedColor: '#FFFFFF',
      darkItemHoverBg: 'rgba(255,255,255,0.12)',
      itemHeight: 40,
      itemMarginInline: 4,
      iconSize: 16,
    },
    Layout: {
      headerBg: '#1A1A1A',
      headerHeight: 48,
      siderBg: '#1A1A1A',
      triggerBg: '#1A1A1A',
      triggerColor: '#C8D0DC',
    },
    Table: {
      headerBg: '#FAFAFA',
      headerColor: '#303133',
      rowHoverBg: '#F5F5F5',
      borderColor: '#E8E8E8',
    },
    Button: {
      primaryShadow: 'none',
      defaultBorderColor: '#D9D9D9',
      defaultHoverBorderColor: '#1476FF',
      defaultHoverColor: '#1476FF',
      borderRadius: 2,
      controlHeight: 32,
    },
    Card: {
      paddingLG: 20,
      borderRadiusLG: 2,
    },
    Input: {
      activeBorderColor: '#1476FF',
      hoverBorderColor: '#1476FF',
      activeShadow: '0 0 0 2px rgba(20,118,255,0.1)',
      borderRadius: 2,
    },
    Select: {
      activeBorderColor: '#1476FF',
      hoverBorderColor: '#1476FF',
      borderRadius: 2,
    },
    Pagination: {
      itemActiveBg: '#1476FF',
    },
    Tabs: {
      inkBarColor: '#1476FF',
      itemActiveColor: '#1476FF',
      itemHoverColor: '#0D5FD9',
    },
    Tag: {
      borderRadiusSM: 2,
    },
  },
};

/** ECharts 华为云色调色板 */
export const HUAWEI_CHART_COLORS = [
  '#1476FF', '#1E9FFF', '#389E0D', '#FA8C16', '#722ED1',
  '#EB2F96', '#13C2C2', '#FADB14', '#DE504E', '#2F54EB',
];

/** ECharts 全局样式 */
export const HUAWEI_CHART_STYLE = {
  textStyle: { fontFamily: '"PingFang SC", "Microsoft YaHei", sans-serif' },
  axisLine: { lineStyle: { color: '#E8E8E8' } },
  splitLine: { lineStyle: { color: '#F0F0F0', type: 'dashed' as const } },
};

/** 华为云控件背景色 */
export const HUAWEI_BG_COLORS = {
  controlDefault: '#F5F5F5',
  controlHover: '#F0F0F0',
  container: '#FAFAFA',
  cardHover: '#FAFCFF',
};
