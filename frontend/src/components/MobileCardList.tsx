/** 窄屏卡片列表
 *
 * 宽表格在手机上只能横向滚动，逐行核对很费劲。这些页面在窄屏下改用卡片：
 * 一行数据 = 一张卡，字段纵向「标签 / 值」排列，一屏能看完一条记录。
 *
 * 桌面端仍然渲染原来的 Table，这里只负责窄屏分支。
 */

import React, { useMemo, useState } from 'react';
import { Empty, Pagination } from 'antd';

export interface MobileCardField {
  label: string;
  value: React.ReactNode;
  /** 占满整行，用于长文本（替换方案、描述等） */
  wide?: boolean;
}

export interface MobileCardProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** 右上角的状态标签 */
  tags?: React.ReactNode;
  fields?: MobileCardField[];
  /** 卡片底部操作按钮 */
  actions?: React.ReactNode;
  onClick?: () => void;
  /** 左侧蓝色强调条，用于缺口、待处理等需要突出的记录 */
  highlighted?: boolean;
  /** 展开后的补充内容（明细表等） */
  children?: React.ReactNode;
}

export const MobileCard: React.FC<MobileCardProps> = ({
  title,
  subtitle,
  tags,
  fields,
  actions,
  onClick,
  highlighted = false,
  children,
}) => (
  <div
    className={`mobile-card${onClick ? ' is-clickable' : ''}${highlighted ? ' is-highlighted' : ''}`}
    onClick={onClick}
    role={onClick ? 'button' : undefined}
    tabIndex={onClick ? 0 : undefined}
    onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
  >
    <div className="mobile-card-head">
      <div className="mobile-card-title">{title}</div>
      {tags && <div className="mobile-card-tags">{tags}</div>}
    </div>
    {subtitle != null && <div className="mobile-card-subtitle">{subtitle}</div>}
    {fields && fields.length > 0 && (
      <div className="mobile-card-fields">
        {fields.map((f, i) => (
          <div key={`${f.label}-${i}`} className={`mobile-card-field${f.wide ? ' is-wide' : ''}`}>
            <span className="field-label">{f.label}</span>
            <span className="field-value">{f.value ?? '-'}</span>
          </div>
        ))}
      </div>
    )}
    {children}
    {actions && <div className="mobile-card-actions" onClick={(e) => e.stopPropagation()}>{actions}</div>}
  </div>
);

export interface MobileCardListProps<T> {
  dataSource: T[];
  rowKey: (record: T, index: number) => React.Key;
  renderCard: (record: T, index: number) => React.ReactNode;
  /** 每页条数；传 false 表示不分页、全部渲染 */
  pageSize?: number | false;
  emptyText?: string;
  /** 受控页码（与 onPageChange 一起用；不传则组件内部维护） */
  current?: number;
  onPageChange?: (page: number) => void;
  /** 'server' 表示 dataSource 已经是当前页数据，不再本地切片（配合 total 使用） */
  paginationMode?: 'client' | 'server';
  /** server 模式下的总条数 */
  total?: number;
}

export function MobileCardList<T>({
  dataSource,
  rowKey,
  renderCard,
  pageSize = 20,
  emptyText = '暂无数据',
  current,
  onPageChange,
  paginationMode = 'client',
  total,
}: MobileCardListProps<T>) {
  const [innerPage, setInnerPage] = useState(1);
  const controlled = current !== undefined && onPageChange !== undefined;
  const page = controlled ? current : innerPage;
  const serverMode = paginationMode === 'server';

  const rows = useMemo(() => {
    if (pageSize === false || serverMode) return dataSource;
    const start = (page - 1) * pageSize;
    return dataSource.slice(start, start + pageSize);
  }, [dataSource, page, pageSize, serverMode]);

  const totalCount = serverMode ? (total ?? dataSource.length) : dataSource.length;

  if (dataSource.length === 0 && !serverMode) {
    return (
      <div className="mobile-card-list">
        <Empty description={emptyText} image={Empty.PRESENTED_IMAGE_SIMPLE} />
      </div>
    );
  }

  return (
    <div className="mobile-card-list">
      {rows.map((record, index) => (
        <React.Fragment key={rowKey(record, index)}>{renderCard(record, index)}</React.Fragment>
      ))}
      {pageSize !== false && totalCount > pageSize && (
        <div className="mobile-card-pagination">
          <Pagination
            simple
            size="small"
            pageSize={pageSize}
            total={totalCount}
            current={page}
            // antd 的 onChange 会带上 pageSize，这里只向上传页码，
            // 保持回调签名与 onPageChange 的声明一致
            onChange={(p) => (controlled ? onPageChange!(p) : setInnerPage(p))}
          />
        </div>
      )}
    </div>
  );
}

export default MobileCardList;
