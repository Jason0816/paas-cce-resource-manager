/**
 * MainLayout 响应式骨架测试
 *
 * 桌面：常驻侧边栏 + Header 内联搜索
 * 窄屏：隐藏侧边栏，改为汉堡按钮唤出的抽屉导航；搜索收成图标 + 顶部抽屉
 */

import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import MainLayout from '../MainLayout';

const setViewport = (width: number) => {
  Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
};

const renderLayout = async (width: number) => {
  setViewport(width);
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <Routes>
          <Route path="/" element={<MainLayout />}>
            <Route path="dashboard" element={<div>页面内容</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
  });
  return result;
};

afterEach(() => {
  setViewport(1024);
});

describe('MainLayout 桌面端', () => {
  it('渲染常驻侧边栏与内联全局搜索，不显示汉堡按钮', async () => {
    const { container } = await renderLayout(1440);
    expect(container.querySelector('.ant-layout-sider')).not.toBeNull();
    expect(screen.queryByLabelText('打开导航菜单')).not.toBeInTheDocument();
    // antd 的 AutoComplete 把 placeholder 渲染成占位 span，而非 input 属性
    expect(screen.getByText('全局搜索...')).toBeInTheDocument();
    expect(screen.getByText('页面内容')).toBeInTheDocument();
  });
});

describe('MainLayout 窄屏', () => {
  it('隐藏侧边栏，改为汉堡按钮 + 抽屉导航', async () => {
    const { container } = await renderLayout(390);
    expect(container.querySelector('.ant-layout-sider')).toBeNull();

    const hamburger = screen.getByLabelText('打开导航菜单');
    expect(hamburger).toBeInTheDocument();

    // 抽屉默认不渲染菜单；点击后才出现
    expect(screen.queryByText('资源趋势')).not.toBeInTheDocument();
    await act(async () => { fireEvent.click(hamburger); });
    expect(screen.getByText('资源趋势')).toBeInTheDocument();
    expect(screen.getByText('回收站')).toBeInTheDocument();
  });

  it('窄屏搜索收成图标，点击后弹出搜索抽屉', async () => {
    await renderLayout(390);
    expect(screen.queryByText('全局搜索...')).not.toBeInTheDocument();

    await act(async () => { fireEvent.click(screen.getByLabelText('全局搜索')); });
    expect(screen.getByText('全局搜索...')).toBeInTheDocument();
  });

  it('平板宽度（768~991）同样走抽屉布局', async () => {
    const { container } = await renderLayout(900);
    expect(container.querySelector('.ant-layout-sider')).toBeNull();
    expect(screen.getByLabelText('打开导航菜单')).toBeInTheDocument();
  });

  it('区域选择器在窄屏下使用紧凑样式', async () => {
    const { container } = await renderLayout(390);
    expect(container.querySelector('.huawei-region-select.is-compact')).not.toBeNull();
  });
});
