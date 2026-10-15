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

const BIZ_DATA = {
  time_points: TP,
  businesses: [
    { business_id: 1, business_name: 'OD', history: history([10, 12, 12]) },
    { business_id: 2, business_name: 'ADS', history: history([30, 30, 28]) },
  ],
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

vi.mock('../../../api/syncHistory', () => ({
  syncHistoryApi: {
    getNodePoolsTrend: vi.fn(() => Promise.resolve(NP_DATA)),
    getBusinessesTrend: vi.fn(() => Promise.resolve(BIZ_DATA)),
    getSpecsTrend: vi.fn(() => Promise.resolve(SPEC_DATA)),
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
    expect(rowCountText()).toContain('共 2 条');

    await selectOption('全部业务', 'ADS');
    expect(rowCountText()).toContain('筛选后 1 条');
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
