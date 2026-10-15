/** ECharts tooltip 通用约束
 *
 * 背景：ECharts 5 的 `tooltip.confine` 默认是 false，tooltip 以鼠标位置为锚点、
 * 允许越出图表容器；容器和卡片都没有 overflow:hidden，鼠标靠近边缘时它会飘到屏幕外。
 * 同时 axis 触发会「每个系列一行」，系列一多（节点池维度线上有 109 条）高度能到两千像素。
 *
 * 这里统一两件事：把 tooltip 约束在图表内 + 限高可滚动。
 */

/** tooltip 最大高度：跟随图表高度，超出部分内部滚动 */
const MAX_HEIGHT_STYLE = 'max-height:70%;overflow-y:auto;';

/** 给任意 tooltip 配置套上「不越界 + 限高可滚动」 */
export function confineTooltip<T extends Record<string, unknown>>(base: T): T & {
  confine: boolean;
  enterable: boolean;
  extraCssText: string;
} {
  return {
    confine: true,
    enterable: true,
    extraCssText: MAX_HEIGHT_STYLE,
    ...base,
  };
}

interface AxisTooltipParam {
  seriesName?: string;
  value?: unknown;
  marker?: string;
  axisValue?: string;
  axisValueLabel?: string;
}

/** 附加信息：根据系列名与当前值补一段说明（例如规格维度的「总卡数」） */
export type TooltipSecondary = (seriesName: string, value: number) => string | null;

/**
 * axis tooltip 的格式化函数：按数值倒序，只列前 N 条，其余汇总成一行。
 *
 * 系列数等于记录数，全部列出来根本读不完；倒序后最先看到的是数量最多的那几个。
 * 数值相同时按名称排序，保证鼠标在时间轴上移动时条目顺序不抖动。
 */
export function topNTooltipFormatter(topN: number, unit = '', secondary?: TooltipSecondary) {
  return (params: AxisTooltipParam | AxisTooltipParam[]): string => {
    const list = (Array.isArray(params) ? params : [params]).filter((p) => p && p.value != null);
    if (list.length === 0) return '';

    const num = (v: unknown) => (typeof v === 'number' ? v : Number(v) || 0);
    const sorted = [...list].sort((a, b) => {
      const diff = num(b.value) - num(a.value);
      return diff !== 0 ? diff : String(a.seriesName ?? '').localeCompare(String(b.seriesName ?? ''));
    });

    const shown = sorted.slice(0, topN);
    const rest = sorted.slice(topN);

    const head = list[0].axisValueLabel ?? list[0].axisValue ?? '';
    const rows = shown
      .map((p) => {
        const value = num(p.value);
        const extra = secondary ? secondary(String(p.seriesName ?? ''), value) : null;
        return '<div style="display:flex;align-items:center;gap:6px;line-height:18px;">'
          + `${p.marker ?? ''}`
          + `<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:200px;">${p.seriesName ?? ''}</span>`
          + `${extra ? `<span style="color:#8A8E99;">${extra}</span>` : ''}`
          + `<b style="margin-left:auto;">${value}${unit}</b>`
          + '</div>';
      })
      .join('');

    const restTotal = rest.reduce((sum, p) => sum + num(p.value), 0);
    const tail = rest.length > 0
      ? `<div style="margin-top:4px;padding-top:4px;border-top:1px solid #eee;color:#8A8E99;">`
        + `其余 ${rest.length} 项 · 合计 ${restTotal}${unit}</div>`
      : '';

    return `<div style="font-size:12px;"><div style="margin-bottom:4px;font-weight:600;">${head}</div>${rows}${tail}</div>`;
  };
}

/** 趋势折线图（多系列）的 axis tooltip：不越界 + 限高滚动 + 只列前 N 条 */
export function trendAxisTooltip(isMobile: boolean, unit = '', secondary?: TooltipSecondary) {
  return confineTooltip({
    trigger: 'axis' as const,
    // 窄屏下图表只有 320px 高，只留 6 条；桌面留 12 条
    formatter: topNTooltipFormatter(isMobile ? 6 : 12, unit, secondary),
  });
}
