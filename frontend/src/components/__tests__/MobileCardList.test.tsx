/**
 * MobileCardList / MobileCard 单元测试
 *
 * 覆盖：内部页码切片、受控页码（资源趋势在用）、pageSize=false 全量渲染、
 * 空态、以及 MobileCard 的字段与展开区渲染。
 */

import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MobileCardList, MobileCard } from '../MobileCardList';

interface Row { id: number; name: string }

const rows: Row[] = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: `节点池-${i + 1}` }));

const renderList = (props: Partial<React.ComponentProps<typeof MobileCardList<Row>>> = {}) => render(
  <MobileCardList<Row>
    dataSource={rows}
    rowKey={(r) => r.id}
    pageSize={10}
    renderCard={(r) => <MobileCard title={r.name} />}
    {...props}
  />,
);

/** 分页按钮的 title 随 antd 语言包变化，这里按 class 取「下一页」 */
const nextPageButton = (container: HTMLElement): HTMLElement => {
  const btn = container.querySelector('.ant-pagination-next');
  if (!btn) throw new Error('未渲染分页的下一页按钮');
  return btn as HTMLElement;
};

describe('MobileCardList', () => {
  it('默认只渲染第一页', () => {
    renderList();
    expect(screen.getByText('节点池-1')).toBeInTheDocument();
    expect(screen.getByText('节点池-10')).toBeInTheDocument();
    expect(screen.queryByText('节点池-11')).not.toBeInTheDocument();
  });

  it('翻页后渲染对应页的数据', () => {
    const { container } = renderList();
    fireEvent.click(nextPageButton(container));
    expect(screen.getByText('节点池-11')).toBeInTheDocument();
    expect(screen.queryByText('节点池-1')).not.toBeInTheDocument();
  });

  it('受控页码时按外部页码本地切片（资源趋势用法）', () => {
    const onPageChange = vi.fn();
    const { container } = renderList({ current: 2, onPageChange });
    // 第 2 页 = 11~20 条
    expect(screen.getByText('节点池-11')).toBeInTheDocument();
    expect(screen.getByText('节点池-20')).toBeInTheDocument();
    expect(screen.queryByText('节点池-1')).not.toBeInTheDocument();

    fireEvent.click(nextPageButton(container));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('pageSize=false 时全部渲染且不显示分页', () => {
    const { container } = renderList({ pageSize: false });
    expect(screen.getByText('节点池-25')).toBeInTheDocument();
    expect(container.querySelector('.ant-pagination')).toBeNull();
  });

  it('数据量不足一页时不显示分页', () => {
    const { container } = renderList({ dataSource: rows.slice(0, 3) });
    expect(container.querySelector('.ant-pagination')).toBeNull();
  });

  it('空数据时展示自定义空态文案', () => {
    renderList({ dataSource: [], emptyText: '暂无节点池' });
    expect(screen.getByText('暂无节点池')).toBeInTheDocument();
  });
});

describe('MobileCard', () => {
  it('渲染标题、标签与字段', () => {
    render(
      <MobileCard
        title="pool-a"
        tags={<span>闲置</span>}
        fields={[
          { label: '起始值', value: 3 },
          { label: '最终值', value: 8 },
        ]}
      />,
    );
    expect(screen.getByText('pool-a')).toBeInTheDocument();
    expect(screen.getByText('闲置')).toBeInTheDocument();
    expect(screen.getByText('起始值')).toBeInTheDocument();
    expect(screen.getByText('8')).toBeInTheDocument();
  });

  it('字段值为空时回退为 "-"', () => {
    render(<MobileCard title="pool-b" fields={[{ label: '备注', value: null }]} />);
    expect(screen.getByText('-')).toBeInTheDocument();
  });

  it('点击卡片触发 onClick', () => {
    const onClick = vi.fn();
    render(<MobileCard title="pool-c" onClick={onClick} />);
    fireEvent.click(screen.getByText('pool-c'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('点击操作区的按钮不会冒泡到卡片 onClick', () => {
    const onClick = vi.fn();
    const onAction = vi.fn();
    render(
      <MobileCard
        title="pool-d"
        onClick={onClick}
        actions={<button type="button" onClick={onAction}>删除</button>}
      />,
    );
    fireEvent.click(screen.getByText('删除'));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('展开区内容作为 children 渲染', () => {
    render(
      <MobileCard title="pool-e">
        <div className="mobile-card-detail">时序明细</div>
      </MobileCard>,
    );
    expect(screen.getByText('时序明细')).toBeInTheDocument();
  });
});
