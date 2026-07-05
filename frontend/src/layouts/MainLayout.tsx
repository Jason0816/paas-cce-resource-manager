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
import { useRegion } from '../contexts/RegionContext';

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
  const { refreshRegions } = useRegion();
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider collapsible collapsed={collapsed} onCollapse={setCollapsed}>
        <div style={{ padding: '16px', textAlign: 'center' }}>
          <Title level={4} style={{ color: '#fff', margin: 0, fontSize: collapsed ? 14 : 16 }}>
            {collapsed ? 'DPRM' : '数据生产资源管理'}
          </Title>
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={menuItems}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header style={{ background: '#fff', padding: '0 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ fontSize: 14, color: '#666' }}>区域筛选：</span>
            <RegionSelector />
          </div>
          <GlobalSearch />
        </Header>
        <Content style={{ margin: 16, padding: 24, background: '#fff', borderRadius: 8, minHeight: 280 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
};

export default MainLayout;
