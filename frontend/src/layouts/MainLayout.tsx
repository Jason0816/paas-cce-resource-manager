import React, { useState } from 'react';
import { Layout, Menu, Typography } from 'antd';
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
} from '@ant-design/icons';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import RegionSelector from '../components/RegionSelector';
import GlobalSearch from '../components/GlobalSearch';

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
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <Layout style={{ height: '100vh', overflow: 'hidden' }}>
      {/* 侧边导航栏 — 华为云控制台深色背景 #282B33，宽度 192px */}
      <Sider
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        width={192}
        style={{ background: '#282B33' }}
      >
        <div className="huawei-sidebar-logo">
          <Title level={5} style={{ color: '#fff', margin: 0, fontSize: collapsed ? 14 : 16, fontWeight: 600 }}>
            {collapsed ? 'DPRM' : '数据生产资源管理'}
          </Title>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
          style={{ borderInlineEnd: 'none' }}
        />
      </Sider>

      <Layout>
        {/* 顶部 Header — 华为云控制台深色背景 #282B33，48px */}
        <Header className="huawei-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 12, color: '#ADB0B8', whiteSpace: 'nowrap' }}>区域筛选</span>
            <div className="huawei-region-select">
              <RegionSelector />
            </div>
          </div>
          <GlobalSearch />
        </Header>

        {/* 内容区 — 华为云浅灰背景 */}
        <Content className="huawei-content" style={{ overflow: 'auto' }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
};

export default MainLayout;
