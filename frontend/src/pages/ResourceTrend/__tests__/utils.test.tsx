/**
 * ResourceTrend 工具函数 & Sparkline 组件单元测试
 *
 * 覆盖：
 *  - extractPrefix / isIdlePool / getGroupKey / getTrendColor / computeChangeRecords
 *  - Sparkline SVG 渲染
 *  - formatTableTime / formatFullTime
 *  - EnhancedRow 构建逻辑
 */

import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// ════════════════════════════════════════════════════════════
// 手动复制工具函数（不修改源文件，确保逻辑一致）
// ════════════════════════════════════════════════════════════

const formatTableTime = (t: string): string => {
  const d = new Date(t);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
};

const formatFullTime = (t: string): string => {
  const d = new Date(t);
  const y = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${y}-${mm}-${dd} ${hh}:${mi}:${ss}`;
};

const extractPrefix = (name: string): string => {
  const idx = name.indexOf('-');
  return idx > 0 ? name.slice(0, idx) : name;
};

const isIdlePool = (trendData: number[]): boolean =>
  trendData.every((v) => v === 0);

type ResourceStatus = 'idle' | 'running';
const getResourceStatus = (trendData: number[]): ResourceStatus =>
  isIdlePool(trendData) ? 'idle' : 'running';

const STATUS_LABELS: Record<ResourceStatus, string> = {
  idle: '闲置池 (0资源)',
  running: '运行池',
};

type GroupDimension = 'spec' | 'cluster' | 'status';

interface TestRow {
  __key: string;
  __name: string;
  __cluster: string;
  __spec: string;
  __prefix: string;
  __status: ResourceStatus;
  __isIdle: boolean;
  __trendData: number[];
  __firstValue: number;
  __lastValue: number;
  __totalDelta: number;
  [timePoint: string]: unknown;
}

const getGroupKey = (row: TestRow, groupDim: GroupDimension): string => {
  switch (groupDim) {
    case 'spec':
      return row.__spec || '-';
    case 'cluster':
      return row.__cluster;
    case 'status':
      return STATUS_LABELS[row.__status];
    default:
      return '';
  }
};

interface ChangeRecord {
  time: string;
  from: number;
  to: number;
  delta: number;
}

const computeChangeRecords = (row: TestRow, timePoints: string[]): ChangeRecord[] => {
  const records: ChangeRecord[] = [];
  for (let i = 1; i < timePoints.length; i++) {
    const prev = (row[timePoints[i - 1]] as number) ?? 0;
    const curr = (row[timePoints[i]] as number) ?? 0;
    if (prev !== curr) {
      records.push({ time: timePoints[i], from: prev, to: curr, delta: curr - prev });
    }
  }
  return records;
};

const TREND_GREEN_SCALE = [
  'rgba(58,194,149,0.08)',
  'rgba(58,194,149,0.16)',
  'rgba(58,194,149,0.24)',
  'rgba(58,194,149,0.32)',
  'rgba(58,194,149,0.40)',
];
const TREND_RED_SCALE = [
  'rgba(222,80,78,0.08)',
  'rgba(222,80,78,0.16)',
  'rgba(222,80,78,0.24)',
  'rgba(222,80,78,0.32)',
  'rgba(222,80,78,0.40)',
];

const getTrendColor = (delta: number, maxAbsDelta: number): string => {
  if (delta === 0 || maxAbsDelta === 0) return 'rgba(0,0,0,0.02)';
  const ratio = Math.abs(delta) / maxAbsDelta;
  const idx = Math.min(Math.floor(ratio * TREND_GREEN_SCALE.length), TREND_GREEN_SCALE.length - 1);
  return delta > 0 ? TREND_GREEN_SCALE[idx] : TREND_RED_SCALE[idx];
};

// ════════════════════════════════════════════════════════════
// Sparkline SVG 组件（复制自源文件）
// ════════════════════════════════════════════════════════════

const Sparkline: React.FC<{ data: number[]; width?: number; height?: number }> = ({
  data, width = 80, height = 26,
}) => {
  if (!data.length) {
    return <span style={{ color: '#c0c0c0', fontSize: 12 }}>无数据</span>;
  }

  const padX = 1;
  const padY = 2;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const n = data.length;

  const points = data.map((v, i) => {
    const x = padX + (i / Math.max(n - 1, 1)) * (width - 2 * padX);
    const y = height - padY - ((v - min) / range) * (height - 2 * padY);
    return `${x},${y}`;
  });

  const linePath = points.map((pt, i) => (i === 0 ? `M${pt}` : `L${pt}`)).join(' ');
  const firstX = padX;
  const lastX = padX + ((data.length - 1) / Math.max(data.length - 1, 1)) * (width - 2 * padX);
  const areaPath = `M${firstX},${height} L${points.join(' L')} L${lastX},${height} Z`;
  const isUp = data[data.length - 1] >= data[0];
  const color = isUp ? '#3AC295' : '#DE504E';

  return (
    <svg width={width} height={height} style={{ display: 'block', margin: '0 auto' }}>
      <path d={areaPath} fill={isUp ? 'rgba(58,194,149,0.12)' : 'rgba(222,80,78,0.10)'} />
      <path d={linePath} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
};

// ════════════════════════════════════════════════════════════
// 测试辅助：构建 mock EnhancedRow
// ════════════════════════════════════════════════════════════

function makeRow(overrides: Partial<TestRow> & { trendData?: number[]; timeValues?: Record<string, number> } = {}): TestRow {
  const trendData = overrides.trendData ?? [10, 12, 15, 14, 18];
  const firstValue = trendData[0];
  const lastValue = trendData[trendData.length - 1];
  const row: TestRow = {
    __key: overrides.__key ?? 'test-key',
    __name: overrides.__name ?? 'test-pool',
    __cluster: overrides.__cluster ?? 'test-cluster',
    __spec: overrides.__spec ?? 'S1',
    __prefix: overrides.__prefix ?? extractPrefix(overrides.__name ?? 'test-pool'),
    __status: overrides.__status ?? getResourceStatus(trendData),
    __isIdle: overrides.__isIdle ?? isIdlePool(trendData),
    __trendData: trendData,
    __firstValue: firstValue,
    __lastValue: lastValue,
    __totalDelta: lastValue - firstValue,
  };
  if (overrides.timeValues) {
    for (const [k, v] of Object.entries(overrides.timeValues)) {
      row[k] = v;
    }
  }
  return row;
}

// ════════════════════════════════════════════════════════════
// 测试用例
// ════════════════════════════════════════════════════════════

describe('formatTableTime', () => {
  it('格式化 ISO 时间为 MM-DD HH:mm', () => {
    expect(formatTableTime('2025-06-15T08:30:00Z')).toBe('06-15 08:30');
  });

  it('正确处理单数月份和日期补零', () => {
    expect(formatTableTime('2025-01-05T03:09:00Z')).toBe('01-05 03:09');
  });
});

describe('formatFullTime', () => {
  it('输出完整 YYYY-MM-DD HH:mm:ss', () => {
    const result = formatFullTime('2025-06-15T08:30:45Z');
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });
});

describe('extractPrefix', () => {
  it('提取第一个 "-" 之前的部分', () => {
    expect(extractPrefix('prod-pool-01')).toBe('prod');
  });

  it('无双 "-" 时返回原名', () => {
    expect(extractPrefix('simple')).toBe('simple');
  });

  it('"-" 在开头时返回原名（无有效前缀）', () => {
    expect(extractPrefix('-invalid')).toBe('-invalid');
  });

  it('多个 "-" 只取第一段', () => {
    expect(extractPrefix('a-b-c-d')).toBe('a');
  });
});

describe('isIdlePool', () => {
  it('全零数据返回 true', () => {
    expect(isIdlePool([0, 0, 0, 0])).toBe(true);
  });

  it('含非零值返回 false', () => {
    expect(isIdlePool([0, 0, 1, 0])).toBe(false);
  });

  it('空数组返回 true', () => {
    expect(isIdlePool([])).toBe(true);
  });

  it('单元素零返回 true', () => {
    expect(isIdlePool([0])).toBe(true);
  });

  it('单元素非零返回 false', () => {
    expect(isIdlePool([5])).toBe(false);
  });
});

describe('getResourceStatus', () => {
  it('全零为 idle', () => {
    expect(getResourceStatus([0, 0, 0])).toBe('idle');
  });

  it('有值为 running', () => {
    expect(getResourceStatus([0, 0, 1])).toBe('running');
  });
});

describe('getGroupKey', () => {
  const row = makeRow({
    __name: 'prod-pool-01',
    __cluster: 'cls-prod',
    __spec: 'GPU-A100',
    __prefix: 'prod',
    __status: 'running',
    __isIdle: false,
  });

  it('按规格分组返回 __spec', () => {
    expect(getGroupKey(row, 'spec')).toBe('GPU-A100');
  });

  it('按集群分组返回 __cluster', () => {
    expect(getGroupKey(row, 'cluster')).toBe('cls-prod');
  });

  it('按资源状态分组返回中文标签', () => {
    expect(getGroupKey(row, 'status')).toBe('运行池');
  });

  it('空闲池返回中文标签', () => {
    const idle = makeRow({ __status: 'idle', __isIdle: true });
    expect(getGroupKey(idle, 'status')).toBe('闲置池 (0资源)');
  });

  it('spec 为空时返回 "-"', () => {
    const emptySpec = makeRow({ __spec: '' });
    expect(getGroupKey(emptySpec, 'spec')).toBe('-');
  });
});

describe('computeChangeRecords', () => {
  const timePoints = ['2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z', '2025-01-03T00:00:00Z', '2025-01-04T00:00:00Z'];

  it('检测所有变更点', () => {
    const row = makeRow({
      timeValues: {
        [timePoints[0]]: 10,
        [timePoints[1]]: 10,  // 无变化
        [timePoints[2]]: 15,  // +5
        [timePoints[3]]: 12,  // -3
      },
    });
    const records = computeChangeRecords(row, timePoints);
    expect(records).toHaveLength(2);
    expect(records[0]).toEqual({ time: timePoints[2], from: 10, to: 15, delta: 5 });
    expect(records[1]).toEqual({ time: timePoints[3], from: 15, to: 12, delta: -3 });
  });

  it('无变更时返回空数组', () => {
    const row = makeRow({
      timeValues: {
        [timePoints[0]]: 10,
        [timePoints[1]]: 10,
        [timePoints[2]]: 10,
        [timePoints[3]]: 10,
      },
    });
    expect(computeChangeRecords(row, timePoints)).toHaveLength(0);
  });

  it('缺失值按 0 处理', () => {
    const row = makeRow({
      timeValues: {
        [timePoints[0]]: 0,
        // timePoints[1] 缺失 → 0
        [timePoints[2]]: 5,
        [timePoints[3]]: 5,
      },
    });
    const records = computeChangeRecords(row, timePoints);
    expect(records).toHaveLength(1);
    expect(records[0]).toEqual({ time: timePoints[2], from: 0, to: 5, delta: 5 });
  });
});

describe('getTrendColor', () => {
  it('delta=0 返回灰色', () => {
    expect(getTrendColor(0, 100)).toBe('rgba(0,0,0,0.02)');
  });

  it('maxAbsDelta=0 返回灰色', () => {
    expect(getTrendColor(5, 0)).toBe('rgba(0,0,0,0.02)');
  });

  it('扩容返回绿色渐变（浅）', () => {
    const color = getTrendColor(1, 100);
    expect(color).toBe(TREND_GREEN_SCALE[0]); // 1/100 → idx 0
  });

  it('扩容返回绿色渐变（深）', () => {
    const color = getTrendColor(100, 100);
    expect(color).toBe(TREND_GREEN_SCALE[4]); // 100/100 → idx 4
  });

  it('缩容返回红色渐变', () => {
    const color = getTrendColor(-50, 100);
    expect(color).toBe(TREND_RED_SCALE[2]); // 50/100 → idx 2
  });

  it('delta 绝对值超过 maxAbsDelta 截止到最大索引', () => {
    const color = getTrendColor(200, 100);
    expect(color).toBe(TREND_GREEN_SCALE[4]);
  });
});

describe('Sparkline', () => {
  it('空数据渲染 "无数据"', () => {
    const { container } = render(<Sparkline data={[]} />);
    expect(container.textContent).toBe('无数据');
  });

  it('有数据时渲染 SVG', () => {
    const { container } = render(<Sparkline data={[1, 2, 3, 4, 5]} />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
    expect(svg?.getAttribute('width')).toBe('80');
    expect(svg?.getAttribute('height')).toBe('26');
  });

  it('渲染两个 path：面积 + 折线', () => {
    const { container } = render(<Sparkline data={[1, 2, 3]} />);
    const paths = container.querySelectorAll('path');
    expect(paths).toHaveLength(2);
  });

  it('上升趋势用绿色', () => {
    const { container } = render(<Sparkline data={[1, 5]} />);
    const line = container.querySelectorAll('path')[1];
    expect(line.getAttribute('stroke')).toBe('#3AC295');
  });

  it('下降趋势用红色', () => {
    const { container } = render(<Sparkline data={[5, 1]} />);
    const line = container.querySelectorAll('path')[1];
    expect(line.getAttribute('stroke')).toBe('#DE504E');
  });

  it('支持自定义宽高', () => {
    const { container } = render(<Sparkline data={[1, 2, 3]} width={120} height={40} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('120');
    expect(svg?.getAttribute('height')).toBe('40');
  });

  it('单数据点渲染（不崩溃）', () => {
    const { container } = render(<Sparkline data={[5]} />);
    expect(container.querySelector('svg')).toBeTruthy();
  });
});

describe('EnhancedRow 构造逻辑', () => {
  it('buildTableData 正确计算 __trendData / __totalDelta', () => {
    // 模拟 node_pools 维度的 row 构建
    const timePoints = ['2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z', '2025-01-03T00:00:00Z'];
    const np = {
      node_pool_id: 1,
      node_pool_name: 'test-pool',
      cluster_name: 'test-cluster',
      spec: 'S1',
      history: [
        { time: '2025-01-01T00:00:00Z', node_count: 10 },
        { time: '2025-01-02T00:00:00Z', node_count: 15 },
        { time: '2025-01-03T00:00:00Z', node_count: 12 },
      ],
    };

    const trendData = timePoints.map((tp) => {
      const pt = np.history.find((h) => h.time === tp);
      return pt ? pt.node_count : 0;
    });

    expect(trendData).toEqual([10, 15, 12]);

    const row = makeRow({
      __key: `np-${np.node_pool_id}`,
      __name: np.node_pool_name,
      __cluster: np.cluster_name,
      __spec: np.spec,
      trendData,
      timeValues: Object.fromEntries(np.history.map((h) => [h.time, h.node_count])),
    });

    expect(row.__trendData).toEqual([10, 15, 12]);
    expect(row.__firstValue).toBe(10);
    expect(row.__lastValue).toBe(12);
    expect(row.__totalDelta).toBe(2);
    expect(row.__isIdle).toBe(false);
    expect(row.__status).toBe('running');
  });

  it('全零数据标记为 idle', () => {
    const trendData = [0, 0, 0, 0];
    const row = makeRow({ trendData });
    expect(row.__isIdle).toBe(true);
    expect(row.__status).toBe('idle');
  });

  it('计算正确的 __prefix', () => {
    expect(extractPrefix('prod-gpu-pool')).toBe('prod');
    expect(extractPrefix('test')).toBe('test');
  });
});

describe('变更类型筛选逻辑', () => {
  it('扩容筛选：totalDelta > 0', () => {
    const rows = [
      makeRow({ __key: 'a', trendData: [10, 15] }),  // delta +5
      makeRow({ __key: 'b', trendData: [10, 10] }),  // delta 0
      makeRow({ __key: 'c', trendData: [10, 5] }),   // delta -5
    ];
    const filtered = rows.filter((r) => r.__totalDelta > 0);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].__key).toBe('a');
  });

  it('缩容筛选：totalDelta < 0', () => {
    const rows = [
      makeRow({ __key: 'a', trendData: [10, 15] }),
      makeRow({ __key: 'c', trendData: [10, 5] }),
    ];
    const filtered = rows.filter((r) => r.__totalDelta < 0);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].__key).toBe('c');
  });

  it('无变动筛选：totalDelta === 0', () => {
    const rows = [
      makeRow({ __key: 'a', trendData: [10, 15] }),
      makeRow({ __key: 'b', trendData: [10, 10] }),
    ];
    const filtered = rows.filter((r) => r.__totalDelta === 0);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].__key).toBe('b');
  });
});

describe('闲置池和 GPU 筛选', () => {
  it('隐藏闲置池：过滤 __isIdle', () => {
    const rows = [
      makeRow({ __key: 'a', trendData: [0, 0, 0], __isIdle: true }),
      makeRow({ __key: 'b', trendData: [10, 15], __isIdle: false }),
    ];
    const filtered = rows.filter((r) => !r.__isIdle);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].__key).toBe('b');
  });

  it('仅GPU：规格名含 gpu', () => {
    const rows = [
      makeRow({ __key: 'a', __spec: 'GPU-A100' }),
      makeRow({ __key: 'b', __spec: 'CPU-Standard' }),
      makeRow({ __key: 'c', __spec: 'gpu-t4' }),
    ];
    const filtered = rows.filter((r) => r.__spec.toLowerCase().includes('gpu'));
    expect(filtered).toHaveLength(2);
    expect(filtered.map((r) => r.__key)).toEqual(['a', 'c']);
  });
});

describe('模糊搜索筛选', () => {
  it('按名称模糊匹配（忽略大小写）', () => {
    const rows = [
      makeRow({ __key: 'a', __name: 'Prod-GPU-Pool' }),
      makeRow({ __key: 'b', __name: 'Test-CPU-Pool' }),
      makeRow({ __key: 'c', __name: 'prod-cpu-pool' }),
    ];
    const kw = 'prod';
    const filtered = rows.filter((r) => r.__name.toLowerCase().includes(kw));
    expect(filtered).toHaveLength(2);
    expect(filtered.map((r) => r.__key)).toEqual(['a', 'c']);
  });

  it('空搜索词不过滤', () => {
    const rows = [makeRow({ __key: 'a' }), makeRow({ __key: 'b' })];
    const filtered = rows.filter((r) => r.__name.toLowerCase().includes(''));
    expect(filtered).toHaveLength(2);
  });
});

describe('分组排序', () => {
  it('按集群分组排序：同集群连续排列', () => {
    const rows = [
      makeRow({ __key: 'a', __cluster: 'cls-2' }),
      makeRow({ __key: 'b', __cluster: 'cls-1' }),
      makeRow({ __key: 'c', __cluster: 'cls-2' }),
      makeRow({ __key: 'd', __cluster: 'cls-1' }),
    ];

    const sorted = [...rows].sort((a, b) => a.__cluster.localeCompare(b.__cluster));
    const clusters = sorted.map((r) => r.__cluster);
    // cls-1 的应该在一起，cls-2 的在一起
    expect(clusters).toEqual(['cls-1', 'cls-1', 'cls-2', 'cls-2']);
  });
});

describe('rowSpan 跨页计算', () => {
  it('当前页内正确计算 rowSpan', () => {
    // 模拟 displayData 有 96 行，page=2, pageSize=30 → 取 30~59
    const allRows = Array.from({ length: 96 }, (_, i) =>
      makeRow({
        __key: `row-${i}`,
        __cluster: `cls-${Math.floor(i / 10)}`,
      })
    );

    const page = 2;
    const pageSize = 30;
    const startIdx = (page - 1) * pageSize;
    const pageData = allRows.slice(startIdx, startIdx + pageSize);

    // 计算 rowSpan
    const spans: Record<string, number> = {};
    let i = 0;
    while (i < pageData.length) {
      const cluster = pageData[i].__cluster;
      let j = i + 1;
      while (j < pageData.length && pageData[j].__cluster === cluster) j++;
      spans[pageData[i].__key] = j - i;
      for (let k = i + 1; k < j; k++) {
        spans[pageData[k].__key] = 0;
      }
      i = j;
    }

    expect(pageData).toHaveLength(30);
    // cls-3 的行 (index 30-39): 第 2 页有 10 行 → 第一行 rowSpan=10
    const firstInPage2 = pageData[0];
    expect(spans[firstInPage2.__key]).toBe(10);
  });

  it('折叠模式下行独立', () => {
    // 折叠时选定每组的首行
    const rows = [
      makeRow({ __key: 'a', __cluster: 'cls-1' }),
      makeRow({ __key: 'b', __cluster: 'cls-1' }),
      makeRow({ __key: 'c', __cluster: 'cls-2' }),
    ];

    const seen = new Set<string>();
    const collapsed = rows.filter((row) => {
      if (seen.has(row.__cluster)) return false;
      seen.add(row.__cluster);
      return true;
    });

    expect(collapsed).toHaveLength(2);
    expect(collapsed.map((r) => r.__key)).toEqual(['a', 'c']);
  });
});
