/**
 * 资源趋势 — 各维度筛选控件回归测试
 *
 * 背景：节点池维度有「节点规格筛选」，但业务/规格维度此前没有任何维度专属筛选，
 * 规格维度连规格类型都筛不了。这里锁定「每个维度都有一套可用的筛选」。
 *
 * 窄屏（390px）下同样要全部可用，所以断点也一并覆盖。
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const TP = ['2026-10-01T02:00:00', '2026-10-02T02:00:00', '2026-10-03T02:00:00'];

const history = (values: number[]) => TP.map((time, i) => ({ time, node_count: values[i] }));

const NP_DATA = {
  time_points: TP,
  node_pools: [
    { node_pool_id: 1, node_pool_name: 'gpu-pool-a', cluster_name: 'c1', spec: 'g5.xlarge', history: history([2, 3, 4]) },
    { node_pool_id: 2, node_pool_name: 'cpu-pool-b', cluster_name: 'c1', spec: 'c9.2xlarge.2', history: history([5, 5, 5]) },
  ],
};

// 业务 fixture：通算 + 智算两段（合计 = 两者相加）
const BIZ_PARTS = [
  { business_id: 1, business_name: 'OD', cpu: [8, 9, 9], ai: [2, 3, 3] },
  { business_id: 2, business_name: 'ADS', cpu: [20, 20, 20], ai: [10, 10, 8] },
];
const BIZ_DATA = {
  time_points: TP,
  businesses: BIZ_PARTS.map((b) => ({
    business_id: b.business_id,
    business_name: b.business_name,
    history: history(b.cpu.map((v, i) => v + b.ai[i])),
  })),
};

const SPEC_DATA = {
  time_points: TP,
  specs: [
    // GPU/NPU 规格在规格管理里填了单台卡数，CPU 规格没有
    { spec: 'snt9b2', type: 'NPU', card_model: 'Ascend910', card_count: 8, history: history([110, 109, 108]) },
    { spec: 'g5.xlarge', type: 'GPU', card_model: 'T4', card_count: 4, history: history([4, 4, 6]) },
    { spec: 'c9.2xlarge.2', type: 'CPU', card_count: null, history: history([20, 20, 20]) },
  ],
};

// ── 一个极简的「服务端」：按参数过滤 / 分页，并返回 total 与 facets ──
const values = (historyList: { node_count: number }[]) => historyList.map((h) => h.node_count);
const delta = (h: { node_count: number }[]) => (h.length ? h[h.length - 1].node_count - h[0].node_count : 0);
const isIdle = (h: { node_count: number }[]) => h.every((p) => !p.node_count);

function applyFilters<T>(
  rows: T[],
  params: any,
  opts: { name: (r: T) => string; spec?: (r: T) => string; type?: (r: T) => string; history: (r: T) => { node_count: number }[] },
): T[] {
  let out = rows;
  if (params.search) out = out.filter((r) => opts.name(r).toLowerCase().includes(params.search.toLowerCase()));
  if (params.spec && opts.spec) out = out.filter((r) => opts.spec!(r) === params.spec);
  if (params.type && opts.type) out = out.filter((r) => opts.type!(r) === params.type);
  if (params.business) out = out.filter((r) => opts.name(r) === params.business);
  if (params.change_type && params.change_type !== 'all') {
    const d = (r: T) => delta(opts.history(r));
    if (params.change_type === 'expand') out = out.filter((r) => d(r) > 0);
    if (params.change_type === 'shrink') out = out.filter((r) => d(r) < 0);
    if (params.change_type === 'none') out = out.filter((r) => d(r) === 0);
  }
  if (params.hide_idle) out = out.filter((r) => !isIdle(opts.history(r)));
  if (params.gpu_only) out = out.filter((r) => (opts.spec ? opts.spec(r) : '').toLowerCase().includes('gpu'));
  return out;
}

function paged<T>(rows: T[], params: any) {
  if (!params.page_size) return rows;
  const start = ((params.page ?? 1) - 1) * params.page_size;
  return rows.slice(start, start + params.page_size);
}

vi.mock('../../../api/syncHistory', () => ({
  syncHistoryApi: {
    getNodePoolsTrend: vi.fn((params: any) => {
      const all = NP_DATA.node_pools;
      const filtered = applyFilters(all, params, {
        name: (r) => r.node_pool_name,
        spec: (r) => r.spec,
        history: (r) => r.history,
      });
      return Promise.resolve({
        ...NP_DATA,
        node_pools: paged(filtered, params),
        total: filtered.length,
        total_all: all.length,
        facets: {
          clusters: [...new Set(all.map((r) => r.cluster_name))],
          specs: [...new Set(all.map((r) => r.spec))],
        },
        granularity: params.granularity ?? 'raw',
      });
    }),
    getBusinessesTrend: vi.fn((params: any) => {
      // 拆分模式：每个业务给 CPU / AI 两行；AI 行带总卡数（假定 4 卡/台）
      const all = params.split_type
        ? BIZ_PARTS.flatMap((b) => [
          { business_id: b.business_id, business_name: b.business_name, resource_type: 'CPU', history: history(b.cpu) },
          {
            business_id: b.business_id,
            business_name: b.business_name,
            resource_type: 'AI',
            history: history(b.ai),
            cards: b.ai.map((v) => v * 4),
            spec_breakdown: [{
              spec: 'g5.xlarge',
              card_model: 'T4',
              card_count: 4,
              history: history(b.ai),
              cards: b.ai.map((v) => v * 4),
            }],
          },
        ])
        : BIZ_DATA.businesses.map((b) => ({ ...b, resource_type: 'ALL' }));
      let rows = all;
      if (params.business) rows = rows.filter((r) => r.business_name === params.business);
      if (params.resource_type) rows = rows.filter((r) => r.resource_type === params.resource_type);
      return Promise.resolve({
        ...BIZ_DATA,
        businesses: paged(rows, params),
        total: rows.length,
        total_all: all.length,
        facets: {
          businesses: BIZ_PARTS.map((b) => b.business_name),
          resource_types: ['CPU', 'AI'],
        },
        granularity: params.granularity ?? 'raw',
      });
    }),
    getSpecsTrend: vi.fn((params: any) => {
      const all = SPEC_DATA.specs;
      const filtered = applyFilters(all, params, {
        name: (r) => r.spec,
        spec: (r) => r.spec,
        type: (r) => r.type,
        history: (r) => r.history,
      });
      return Promise.resolve({
        ...SPEC_DATA,
        specs: paged(filtered, params),
        total: filtered.length,
        total_all: all.length,
        facets: {
          types: ['CPU', 'GPU', 'NPU'].filter((t) => all.some((r) => r.type === t)),
          specs: all.map((r) => r.spec),
        },
        granularity: params.granularity ?? 'raw',
      });
    }),
  },
}));

vi.mock('../../../contexts/RegionContext', () => ({
  useRegion: () => ({
    regions: [{ id: 2, name: '华东二', region_id: 'cn-east-4' }],
    selectedRegionId: 2,
    setSelectedRegionId: vi.fn(),
    loading: false,
  }),
}));

// ECharts 在 jsdom 下没有 canvas，渲染真实图表会抛错
vi.mock('echarts-for-react', () => ({ default: () => <div data-testid="echarts-stub" /> }));

import ResourceTrend from '../index';

/** 渲染并把视图切到「表格」，避免图表干扰断言 */
const renderPage = async (width: number) => {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
  await act(async () => {
    render(<MemoryRouter><ResourceTrend /></MemoryRouter>);
  });
  await act(async () => { await Promise.resolve(); });
};

const switchDimension = async (label: string) => {
  const item = screen.getAllByText(label).find((el) => el.closest('.ant-segmented-item'));
  if (!item) throw new Error(`找不到维度切换项: ${label}`);
  await act(async () => { item.click(); });
};

const selectOption = async (selectText: string, optionLabel: string) => {
  const holder = screen.getByText(selectText).closest('.ant-select');
  if (!holder) throw new Error(`找不到下拉: ${selectText}`);
  await act(async () => {
    (holder.querySelector('.ant-select-selector') as HTMLElement).dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true }),
    );
  });
  const option = await screen.findByTitle(optionLabel);
  await act(async () => { option.click(); });
};

const rowCountText = () => document.querySelector('.trend-filters')?.textContent || '';

beforeEach(() => { vi.clearAllMocks(); });
afterEach(() => { Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 }); });

describe.each([
  ['桌面 1440px', 1440],
  ['窄屏 390px', 390],
])('资源趋势筛选控件 — %s', (_label, width) => {
  it('节点池维度：搜索框文案 + 节点规格筛选', async () => {
    await renderPage(width);
    await switchDimension('节点池');
    expect(screen.getByPlaceholderText('搜索节点池名称...')).toBeInTheDocument();
    expect(screen.getByText('节点规格筛选')).toBeInTheDocument();
  });

  it('业务维度：搜索框文案 + 业务筛选', async () => {
    await renderPage(width);
    await switchDimension('业务');
    expect(screen.getByPlaceholderText('搜索业务名称...')).toBeInTheDocument();
    expect(screen.getByText('全部业务')).toBeInTheDocument();
  });

  it('规格维度：搜索框文案 + 规格类型筛选', async () => {
    await renderPage(width);
    await switchDimension('规格');
    expect(screen.getByPlaceholderText('搜索规格名称...')).toBeInTheDocument();
    expect(screen.getByText('全部规格类型')).toBeInTheDocument();
  });
});

describe('筛选实际生效', () => {
  it('规格维度按类型筛选后行数下降', async () => {
    await renderPage(1440);
    await switchDimension('规格');
    expect(rowCountText()).toContain('共 3 条');

    await selectOption('全部规格类型', 'GPU');
    expect(rowCountText()).toContain('筛选后 1 条');
  });

  it('业务维度按业务筛选后行数下降', async () => {
    await renderPage(1440);
    await switchDimension('业务');
    // 拆分模式：2 个业务 × 通算/智算 = 4 行
    expect(rowCountText()).toContain('共 4 条');

    await selectOption('全部业务', 'ADS');
    expect(rowCountText()).toContain('筛选后 2 条');
  });

  it('重置筛选后恢复全部数据', async () => {
    await renderPage(1440);
    await switchDimension('规格');
    await selectOption('全部规格类型', 'GPU');
    expect(rowCountText()).toContain('筛选后 1 条');

    await act(async () => { screen.getByText('重置筛选').click(); });
    expect(rowCountText()).toContain('筛选后 3 条');
  });
});

// ════════════════════════════════════════════════════════════
// 规格维度：GPU/NPU 规格额外展示总卡数
// ════════════════════════════════════════════════════════════

const switchToTableView = async () => {
  const item = screen.getAllByText('表格').find((el) => el.closest('.ant-segmented-item'));
  if (!item) throw new Error('找不到"表格"视图切换项');
  await act(async () => { item.click(); });
};

describe('规格维度卡数展示', () => {
  it('桌面表格：新增「卡/台」列，起始值/最终值补总卡数副行', async () => {
    await renderPage(1440);
    await switchDimension('规格');
    await switchToTableView();

    // 列头（antd 会额外渲染一份隐藏的测量行，所以用 getAllByText）
    expect(screen.getAllByText('卡/台').length).toBeGreaterThan(0);
    // snt9b2: 110 台 × 8 卡 = 880，108 台 × 8 卡 = 864
    expect(screen.getByText('880 卡')).toBeInTheDocument();
    expect(screen.getByText('864 卡')).toBeInTheDocument();
    // GPU-T4: 4 台 × 4 卡 = 16
    expect(screen.getAllByText('16 卡').length).toBeGreaterThan(0);
  });

  it('桌面表格：CPU 规格不显示卡数', async () => {
    await renderPage(1440);
    await switchDimension('规格');
    await switchToTableView();
    // c9.2xlarge.2 有 20 台，若被当成带卡资源会渲染成 "20 卡"
    expect(screen.queryByText('20 卡')).not.toBeInTheDocument();
  });

  it('窄屏卡片：展示「卡/台」与「总卡数」字段', async () => {
    await renderPage(390);
    await switchDimension('规格');
    await switchToTableView();

    expect(screen.getAllByText('卡/台').length).toBeGreaterThan(0);
    expect(screen.getAllByText('总卡数').length).toBeGreaterThan(0);
    expect(screen.getByText('880 → 864')).toBeInTheDocument();
    expect(screen.getByText('8（Ascend910）')).toBeInTheDocument();
  });
});

// ════════════════════════════════════════════════════════════
// 服务端聚合 / 分页 / 只显示变化时点
// ════════════════════════════════════════════════════════════

import { syncHistoryApi } from '../../../api/syncHistory';
const npApi = syncHistoryApi.getNodePoolsTrend as unknown as ReturnType<typeof vi.fn>;

describe('服务端参数联动', () => {
  beforeEach(() => { npApi.mockClear(); });

  it('默认落在表格视图（图表在系列多时不可读）', async () => {
    await renderPage(1440);
    expect(document.querySelector('.ant-table')).not.toBeNull();
  });

  it('切换粒度后带上 granularity 参数', async () => {
    await renderPage(1440);
    await selectOption('原始', '按天');
    const last = npApi.mock.calls[npApi.mock.calls.length - 1]?.[0];
    expect(last?.granularity).toBe('day');
  });

  it('开启「仅变化时点」后带上 changed_only', async () => {
    await renderPage(1440);
    await act(async () => { screen.getByText('仅变化时点').click(); });
    const last = npApi.mock.calls[npApi.mock.calls.length - 1]?.[0];
    expect(last?.changed_only).toBe(true);
  });

  it('翻页走服务端分页参数', async () => {
    await renderPage(1440);
    // 两行数据、pageSize=30，分页器只有 1 页 → 直接断言首屏请求的分页参数
    const first = npApi.mock.calls[0]?.[0];
    expect(first?.page).toBe(1);
    expect(first?.page_size).toBe(30);
  });

  it('筛选变化会把页码重置为 1', async () => {
    await renderPage(1440);
    await selectOption('全部类型', '仅扩容');
    const last = npApi.mock.calls[npApi.mock.calls.length - 1]?.[0];
    expect(last?.page).toBe(1);
    expect(last?.change_type).toBe('expand');
  });
});

// ════════════════════════════════════════════════════════════
// 业务维度：通算 / 智算 拆分
// ════════════════════════════════════════════════════════════

const bizApi = syncHistoryApi.getBusinessesTrend as unknown as ReturnType<typeof vi.fn>;

describe('业务维度通算/智算拆分', () => {
  beforeEach(() => { bizApi.mockClear(); });

  it('默认按类型拆行，请求带 split_type=true', async () => {
    await renderPage(1440);
    await switchDimension('业务');
    const last = bizApi.mock.calls[bizApi.mock.calls.length - 1]?.[0];
    expect(last?.split_type).toBe(true);
  });

  it('表格出现「资源类型」列与通算/智算标签', async () => {
    await renderPage(1440);
    await switchDimension('业务');
    expect(screen.getAllByText('资源类型').length).toBeGreaterThan(0);
    expect(screen.getAllByText('通算').length).toBeGreaterThan(0);
    expect(screen.getAllByText('智算').length).toBeGreaterThan(0);
  });

  it('切到「合计」后两个类型合并成一行', async () => {
    await renderPage(1440);
    await switchDimension('业务');
    await selectOption('通算/智算拆分', '合计');
    const last = bizApi.mock.calls[bizApi.mock.calls.length - 1]?.[0];
    expect(last?.split_type).toBe(false);
    expect(screen.queryByText('资源类型')).not.toBeInTheDocument();
  });

  it('切到「仅智算」带 resource_type=AI', async () => {
    await renderPage(1440);
    await switchDimension('业务');
    await selectOption('通算/智算拆分', '仅智算');
    const last = bizApi.mock.calls[bizApi.mock.calls.length - 1]?.[0];
    expect(last?.resource_type).toBe('AI');
  });

  it('窄屏卡片上智算行展示总卡数', async () => {
    await renderPage(390);
    await switchDimension('业务');
    // OD 的智算节点数 [2,3,3]，按 4 卡/台 → [8,12,12]
    expect(screen.getAllByText('8 → 12').length).toBeGreaterThan(0);
  });
});

describe('智算行展开规格明细', () => {
  it('点击智算行展开后列出各规格的数量与卡数', async () => {
    await renderPage(1440);
    await switchDimension('业务');

    const aiTag = screen.getAllByText('智算')[0];
    const rowEl = aiTag.closest('tr') as HTMLElement;
    await act(async () => { rowEl.click(); });

    // 明细表：规格名 + 卡型号 + 卡/台列头
    expect(await screen.findByText('g5.xlarge')).toBeInTheDocument();
    expect(screen.getAllByText('卡型号').length).toBeGreaterThan(0);
    expect(screen.getAllByText('卡/台').length).toBeGreaterThan(0);
    expect(screen.getAllByText('总卡数(末)').length).toBeGreaterThan(0);
  });
});
