/** 华为云控制台风格 — 页面头部卡片 (ti-service-header-card) */

import React from 'react';
import { Breadcrumb, Tabs } from 'antd';

export interface PageHeaderProps {
  title: string;
  description?: string;
  breadcrumb?: Array<{ label: string; path?: string }>;
  extra?: React.ReactNode;
  tabs?: Array<{ key: string; label: string }>;
  activeTab?: string;
  onTabChange?: (key: string) => void;
}

const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  description,
  breadcrumb,
  extra,
  tabs,
  activeTab,
  onTabChange,
}) => {
  return (
    <div className="huawei-page-header">
      {/* 面包屑 */}
      {breadcrumb && breadcrumb.length > 0 && (
        <Breadcrumb
          style={{ marginBottom: 8 }}
          items={breadcrumb.map((item) => ({
            title: item.label,
            ...(item.path ? { href: item.path } : {}),
          }))}
        />
      )}

      {/* 标题行 */}
      <div className="title-row">
        <div>
          <div className="title-text">{title}</div>
          {description && <div className="description-text">{description}</div>}
        </div>
        {extra && <div className="actions">{extra}</div>}
      </div>

      {/* 标签栏 */}
      {tabs && tabs.length > 0 && (
        <div className="tabs-row">
          <Tabs
            activeKey={activeTab}
            onChange={onTabChange}
            size="small"
            items={tabs}
          />
        </div>
      )}
    </div>
  );
};

export default PageHeader;
