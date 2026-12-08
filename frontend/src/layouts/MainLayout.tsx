import React, { useEffect, useState } from 'react';
import { Layout, Menu, Typography, Drawer, Button } from 'antd';
import {
  DashboardOutlined,
  GlobalOutlined,
  ClusterOutlined,
  TeamOutlined,
  ProfileOutlined,
  ShopOutlined,
  BarChartOutlined,
  LineChartOutlined,
  FileTextOutlined,
  ImportOutlined,
  DeleteOutlined,
  MenuOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import RegionSelector from '../components/RegionSelector';
import GlobalSearch from '../components/GlobalSearch';
import useResponsive from '../hooks/useResponsive';

const { Header, Sider, Content } = Layout;
const { Title } = Typography;

const menuItems = [
  { key: '/dashboard', icon: <DashboardOutlined />, label: '总览仪表盘' },
  { key: '/regions', icon: <GlobalOutlined />, label: '区域管理' },
  { key: '/resources', icon: <ClusterOutlined />, label: '资源列表' },
  { key: '/businesses', icon: <TeamOutlined />, label: '业务管理' },
  { key: '/specs', icon: <ProfileOutlined />, label: '规格管理' },
  { key: '/supplies', icon: <ShopOutlined />, label: '供应管理' },
  { key: '/gap', icon: <BarChartOutlined />, label: 'Gap分析' },
  { key: '/resource-trend', icon: <LineChartOutlined />, label: '资源趋势' },
  { key: '/audit', icon: <FileTextOutlined />, label: '操作日志' },
  { key: '/data-io', icon: <ImportOutlined />, label: '导入导出' },
  { key: '/trash', icon: <DeleteOutlined />, label: '回收站' },
];

const MainLayout: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { isMobile, isCompact } = useResponsive();

  // 从窄屏切回桌面时，抽屉留着的状态会让布局看起来没恢复
  useEffect(() => {
    if (!isCompact) {
      setNavOpen(false);
      setSearchOpen(false);
    }
  }, [isCompact]);

  const handleNavigate = (key: string) => {
    navigate(key);
    setNavOpen(false);
  };

  const navMenu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[location.pathname]}
      items={menuItems}
      onClick={({ key }) => handleNavigate(key)}
      style={{ borderInlineEnd: 'none' }}
    />
  );

  return (
    <Layout className="huawei-layout">
      {/* 侧边导航栏 — 华为云控制台深色背景 #141A26，宽度 192px
          窄屏下不占用横向空间，改为 Header 汉堡按钮唤出的抽屉 */}
      {!isCompact && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          width={192}
          style={{ background: '#141A26' }}
        >
          <div className="huawei-sidebar-logo">
            <Title level={5} style={{ color: '#fff', margin: 0, fontSize: collapsed ? 14 : 16, fontWeight: 600 }}>
              {collapsed ? 'DPRM' : '数据生产资源管理'}
            </Title>
          </div>
          {navMenu}
        </Sider>
      )}

      <Layout>
        {/* 顶部 Header — 华为云控制台深色背景 #141A26，48px */}
        <Header className="huawei-header">
          <div className="huawei-header-left">
            {isCompact && (
              <Button
                type="text"
                className="huawei-header-icon-btn"
                aria-label="打开导航菜单"
                icon={<MenuOutlined />}
                onClick={() => setNavOpen(true)}
              />
            )}
            <span className="huawei-header-label">区域筛选</span>
            <div className={`huawei-region-select${isCompact ? ' is-compact' : ''}`}>
              <RegionSelector compact={isCompact} />
            </div>
          </div>

          {/* 桌面内联搜索；窄屏收成图标 + 抽屉，避免输入框在 48px Header 里被挤压 */}
          {!isCompact && <GlobalSearch />}
          {isCompact && (
            <Button
              type="text"
              className="huawei-header-icon-btn"
              aria-label="全局搜索"
              icon={<SearchOutlined />}
              onClick={() => setSearchOpen(true)}
            />
          )}
        </Header>

        {/* 内容区 — 华为云浅灰背景 */}
        <Content className="huawei-content" style={{ overflow: 'auto' }}>
          <Outlet />
        </Content>
      </Layout>

      {/* 窄屏导航抽屉 */}
      <Drawer
        placement="left"
        open={navOpen}
        onClose={() => setNavOpen(false)}
        width={240}
        closable={false}
        styles={{ body: { padding: 0, background: '#141A26' }, header: { display: 'none' } }}
      >
        <div className="huawei-sidebar-logo">
          <Title level={5} style={{ color: '#fff', margin: 0, fontSize: 16, fontWeight: 600 }}>
            数据生产资源管理
          </Title>
        </div>
        {navMenu}
      </Drawer>

      {/* 窄屏全局搜索抽屉 */}
      <Drawer
        placement="top"
        height="auto"
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="全局搜索"
        styles={{ body: { padding: 12 } }}
      >
        <GlobalSearch width="100%" />
      </Drawer>
    </Layout>
  );
};

export default MainLayout;
