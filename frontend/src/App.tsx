import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { huaweiTheme } from './styles/theme';
import { RegionProvider } from './contexts/RegionContext';
import MainLayout from './layouts/MainLayout';
import ErrorBoundary from './components/ErrorBoundary';
import DashboardPage from './pages/Dashboard/DashboardPage';
import RegionList from './pages/Regions/RegionList';
import ResourceTree from './pages/Resources/ResourceTree';
import BusinessList from './pages/Businesses/BusinessList';
import SpecList from './pages/Specs/SpecList';
import SupplyList from './pages/Supplies/SupplyList';
import GapAnalysis from './pages/Gap/GapAnalysis';
import AuditLogList from './pages/Audit/AuditLogList';
import ImportExportPage from './pages/ImportExport/ImportExportPage';
import TrashPage from './pages/Trash/TrashPage';
import ResourceTrend from './pages/ResourceTrend';

const App: React.FC = () => {
  return (
    <ConfigProvider theme={huaweiTheme} locale={zhCN}>
      <BrowserRouter>
        <RegionProvider>
          <Routes>
            <Route path="/" element={<MainLayout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="dashboard" element={<ErrorBoundary><DashboardPage /></ErrorBoundary>} />
              <Route path="regions" element={<ErrorBoundary><RegionList /></ErrorBoundary>} />
              <Route path="resources" element={<ErrorBoundary><ResourceTree /></ErrorBoundary>} />
              <Route path="businesses" element={<ErrorBoundary><BusinessList /></ErrorBoundary>} />
              <Route path="specs" element={<ErrorBoundary><SpecList /></ErrorBoundary>} />
              <Route path="supplies" element={<ErrorBoundary><SupplyList /></ErrorBoundary>} />
              <Route path="gap" element={<ErrorBoundary><GapAnalysis /></ErrorBoundary>} />
              <Route path="audit" element={<ErrorBoundary><AuditLogList /></ErrorBoundary>} />
              <Route path="data-io" element={<ErrorBoundary><ImportExportPage /></ErrorBoundary>} />
              <Route path="import-export" element={<Navigate to="/data-io" replace />} />
              <Route path="trash" element={<ErrorBoundary><TrashPage /></ErrorBoundary>} />
              <Route path="resource-trend" element={<ErrorBoundary><ResourceTrend /></ErrorBoundary>} />
            </Route>
          </Routes>
        </RegionProvider>
      </BrowserRouter>
    </ConfigProvider>
  );
};

export default App;
