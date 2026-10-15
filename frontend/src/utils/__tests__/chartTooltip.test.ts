/**
 * chartTooltip 单元测试
 *
 * 回归目标：图表 tooltip 不能越出屏幕、且系列过多时不能把所有条目都堆进去。
 */

import { describe, it, expect } from 'vitest';
import { confineTooltip, topNTooltipFormatter, trendAxisTooltip } from '../chartTooltip';

const p = (seriesName: string, value: number, axisValue = '10-01 02:00') => ({
  seriesName,
  value,
  marker: `<i>${seriesName}</i>`,
  axisValue,
  axisValueLabel: axisValue,
});

describe('confineTooltip', () => {
  it('默认加上 confine / enterable / 限高滚动', () => {
    const t = confineTooltip({ trigger: 'axis' });
    expect(t.confine).toBe(true);
    expect(t.enterable).toBe(true);
    expect(t.extraCssText).toContain('max-height');
    expect(t.extraCssText).toContain('overflow-y:auto');
    expect(t.trigger).toBe('axis');
  });

  it('保留调用方自己的配置', () => {
    const formatter = () => 'x';
    const t = confineTooltip({ trigger: 'axis', formatter });
    expect(t.formatter).toBe(formatter);
  });
});

describe('topNTooltipFormatter', () => {
  const fmt = topNTooltipFormatter(3);

  it('按数值倒序排列', () => {
    const html = fmt([p('a', 5), p('b', 30), p('c', 12)]);
    // 用 marker（<i>name</i>）定位，避免撞上样式里的普通字母
    expect(html.indexOf('<i>b</i>')).toBeLessThan(html.indexOf('<i>c</i>'));
    expect(html.indexOf('<i>c</i>')).toBeLessThan(html.indexOf('<i>a</i>'));
  });

  it('只列前 N 条，其余汇总为一行', () => {
    const html = fmt([p('a', 1), p('b', 2), p('c', 3), p('d', 4), p('e', 5)]);
    expect(html).toContain('其余 2 项 · 合计 3');
    // 被截掉的 a+b 不应单独成行出现
    expect(html).not.toContain('<i>a</i>');
    expect(html).not.toContain('<i>b</i>');
    expect(html).toContain('<i>e</i>');
  });

  it('条数不超过 N 时不出现"其余"', () => {
    const html = fmt([p('a', 1), p('b', 2)]);
    expect(html).not.toContain('其余');
  });

  it('数值相同时按名称排序，保证顺序稳定', () => {
    const html = fmt([p('zeta', 7), p('alpha', 7)]);
    expect(html.indexOf('<i>alpha</i>')).toBeLessThan(html.indexOf('<i>zeta</i>'));
  });

  it('显示时间点作为表头', () => {
    const html = fmt([p('a', 1, '10-03 02:00')]);
    expect(html).toContain('10-03 02:00');
  });

  it('空参数返回空字符串', () => {
    expect(fmt([])).toBe('');
  });

  it('支持单位后缀', () => {
    const withUnit = topNTooltipFormatter(2, ' 节点');
    expect(withUnit([p('a', 3)])).toContain('3 节点');
  });
});

describe('trendAxisTooltip', () => {
  it('窄屏列 6 条，桌面列 12 条', () => {
    const many = Array.from({ length: 20 }, (_, i) => p(`pool-${i}`, i + 1));

    const mobileHtml = trendAxisTooltip(true).formatter(many);
    expect(mobileHtml).toContain('其余 14 项');

    const desktopHtml = trendAxisTooltip(false).formatter(many);
    expect(desktopHtml).toContain('其余 8 项');
  });

  it('始终带 confine，避免 tooltip 漂到屏幕外', () => {
    expect(trendAxisTooltip(true).confine).toBe(true);
    expect(trendAxisTooltip(false).confine).toBe(true);
  });
});

describe('topNTooltipFormatter 的附加信息（规格维度的总卡数）', () => {
  const cardCount: Record<string, number> = { snt9b2: 8, 'g5.xlarge': 4 };

  it('按系列补上附加文案', () => {
    const fmt = topNTooltipFormatter(5, ' 节点', (name, value) => {
      const perNode = cardCount[name];
      return perNode ? `${value * perNode} 卡` : null;
    });
    const html = fmt([p('snt9b2', 110), p('g5.xlarge', 4)]);
    expect(html).toContain('880 卡');   // 110 × 8
    expect(html).toContain('16 卡');    // 4 × 4
  });

  it('返回 null 的系列不追加任何文案', () => {
    const fmt = topNTooltipFormatter(5, '', (name) => (cardCount[name] ? 'ZZZ' : null));
    const html = fmt([p('c9.2xlarge.2', 20)]);
    expect(html).not.toContain('ZZZ');
    expect(html).toContain('20');
  });

  it('不传附加函数时行为不变', () => {
    const html = topNTooltipFormatter(5)([p('snt9b2', 110)]);
    expect(html).toContain('110');
    expect(html).not.toContain('卡');
  });

  it('trendAxisTooltip 透传附加函数', () => {
    const t = trendAxisTooltip(false, ' 节点', (name, value) => (cardCount[name] ? `${value * 8} 卡` : null));
    expect(t.formatter([p('snt9b2', 3)])).toContain('24 卡');
  });
});
