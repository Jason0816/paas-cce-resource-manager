/** 华为云控制台风格 — Ant Design 5 ConfigProvider 主题配置
 *
 * 颜色体系来源于华为云控制台实际 CSS Variables:
 *   主色 brand-6:  #5E7CE0  (--ti-base-color-brand-6)
 *   主色 hover:    #344899  (--ti-base-color-brand-5)
 *   主色 active:   #526ECC  (--ti-color-bg-primary-active-2)
 *   链接色:        #526ECC  (--ti-color-text-link)
 *   页面底色:      #EEF0F5  (--ti-color-bg-page)
 *   卡片/容器白:   #FFFFFF  (--ti-color-bg-container-1)
 *   表头底色:      #F2F5FC  (--ti-color-bg-table-header)
 *   悬停色:        #F2F5FC  (--ti-color-bg-hover)
 *   正文:          #252B3A  (--ti-color-text-primary)
 *   次要文字:      #575D6C  (--ti-color-text-secondary)
 *   占位/弱化:     #8A8E99  (--ti-color-text-placeholder)
 *   禁用文字:      #ADB0B8  (--ti-color-text-disabled)
 *   边框:          #DFE1E6  (--ti-color-border-divider-1)
 *   控件边框:      #ADB0B8  (--ti-color-border-default)
 *   导航深色背景:  #282B33  (--ti-color-bg-navigation-1)
 *   导航文字:      #ADB0B8  (--ti-color-text-navigation-default)
 */

import type { ThemeConfig } from 'antd';

export const huaweiTheme: ThemeConfig = {
  token: {
    colorPrimary: '#5E7CE0',
    colorSuccess: '#3AC295',
    colorWarning: '#E37D29',
    colorError: '#DE504E',
    colorInfo: '#5E7CE0',
    borderRadius: 2,
    fontFamily: '"Helvetica", "Arial", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "微软雅黑", sans-serif',
    colorBgContainer: '#FFFFFF',
    colorBgLayout: '#EEF0F5',
    colorBorderSecondary: '#DFE1E6',
    colorText: '#252B3A',
    colorTextSecondary: '#575D6C',
    fontSize: 12,
    lineHeight: 1.5,
  },
  components: {
    Menu: {
      darkItemBg: '#282B33',
      darkItemColor: '#ADB0B8',
      darkItemSelectedBg: '#5E7CE0',
      darkItemSelectedColor: '#FFFFFF',
      darkItemHoverBg: 'rgba(255,255,255,0.1)',
      itemHeight: 40,
      itemMarginInline: 4,
      iconSize: 16,
    },
    Layout: {
      headerBg: '#282B33',
      headerHeight: 48,
      siderBg: '#282B33',
      triggerBg: '#282B33',
      triggerColor: '#ADB0B8',
    },
    Table: {
      headerBg: '#F2F5FC',
      headerColor: '#252B3A',
      rowHoverBg: '#F2F5FC',
      borderColor: '#DFE1E6',
    },
    Button: {
      primaryShadow: 'none',
      defaultBorderColor: '#ADB0B8',
      defaultHoverBorderColor: '#5E7CE0',
      defaultHoverColor: '#5E7CE0',
      borderRadius: 2,
      controlHeight: 32,
    },
    Card: {
      paddingLG: 16,
      borderRadiusLG: 2,
    },
    Input: {
      activeBorderColor: '#5E7CE0',
      hoverBorderColor: '#575D6C',
      activeShadow: '0 0 0 2px rgba(94,124,224,0.1)',
      borderRadius: 2,
    },
    Select: {
      activeBorderColor: '#5E7CE0',
      hoverBorderColor: '#575D6C',
      borderRadius: 2,
    },
    Pagination: {
      itemActiveBg: '#5E7CE0',
    },
    Tabs: {
      inkBarColor: '#5E7CE0',
      itemActiveColor: '#5E7CE0',
      itemHoverColor: '#344899',
    },
    Tag: {
      borderRadiusSM: 2,
    },
  },
};

/** ECharts 华为云控制台色调色板 (基于 --ti 20色图表盘) */
export const HUAWEI_CHART_COLORS = [
  '#5E7CE0', '#0BB8B2', '#6E51E0', '#5CB300', '#FFB700', '#33BCF2',
  '#BA53E6', '#E61C81', '#C2C2C2', '#7EB7FC',
];

/** ECharts 全局样式 */
export const HUAWEI_CHART_STYLE = {
  textStyle: { fontFamily: '"Helvetica", "Arial", "PingFang SC", "Microsoft YaHei", sans-serif' },
  axisLine: { lineStyle: { color: '#DFE1E6' } },
  splitLine: { lineStyle: { color: '#F0F0F0', type: 'dashed' as const } },
};

/** 华为云控件背景色 */
export const HUAWEI_BG_COLORS = {
  controlDefault: '#F2F5FC',
  controlHover: '#E9EDFA',
  container: '#F2F5FC',
  cardHover: '#F2F5FC',
};
