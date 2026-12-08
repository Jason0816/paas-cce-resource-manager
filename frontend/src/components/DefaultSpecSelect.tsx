import React, { useState, useEffect } from 'react';
import { Select, Tooltip } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import { specApi } from '../api/specs';
import { Spec } from '../types';

interface DefaultSpecSelectProps {
  value?: string | null;
  onChange?: (value: string | null) => void;
  isInvalid?: boolean;
}

let _specsCache: Spec[] | null = null;
let _specsPromise: Promise<Spec[]> | null = null;

function buildSpecLabel(spec: Spec): string {
  const base = `${spec.name} (CPU: ${spec.cpu_cores}核, 内存: ${spec.memory_gb}GB)`;
  if ((spec.type === 'GPU' || spec.type === 'NPU') && spec.card_model && spec.card_count) {
    return `${base}, ${spec.card_model} ×${spec.card_count}`;
  }
  return base;
}

function loadAllSpecs(): Promise<Spec[]> {
  if (_specsCache) return Promise.resolve(_specsCache);
  if (_specsPromise) return _specsPromise;
  _specsPromise = specApi.list().then((data) => {
    const list = (Array.isArray(data) ? data : []) as unknown as Spec[];
    _specsCache = list;
    _specsPromise = null;
    return list;
  }).catch(() => {
    _specsPromise = null;
    return [];
  });
  return _specsPromise;
}

const INVALID_STYLE = {
  border: '1px solid #F04438',
  background: '#fff1f0',
  borderRadius: 6,
};

const DefaultSpecSelect: React.FC<DefaultSpecSelectProps> = ({ value, onChange, isInvalid = false }) => {
  const [specOptions, setSpecOptions] = useState<{ label: string; value: string }[]>(
    _specsCache ? _specsCache.map((s) => ({ label: buildSpecLabel(s), value: s.name })) : []
  );
  const [loading, setLoading] = useState(!_specsCache);

  useEffect(() => {
    if (_specsCache) {
      setSpecOptions(_specsCache.map((s) => ({ label: buildSpecLabel(s), value: s.name })));
      setLoading(false);
      return;
    }
    setLoading(true);
    loadAllSpecs().then((list) => {
      setSpecOptions(list.map((s) => ({ label: buildSpecLabel(s), value: s.name })));
      setLoading(false);
    });
  }, []);

  const selectElement = (
    <Select
      value={value || undefined}
      onChange={(val: string | null) => onChange?.(val)}
      options={specOptions}
      allowClear
      showSearch
      loading={loading}
      placeholder="自动计算"
      style={{ minWidth: 150 }}
      suffixIcon={isInvalid ? <WarningOutlined style={{ color: '#F66F6A' }} /> : undefined}
      filterOption={(input, option) => (option?.label as string || '').toLowerCase().includes(input.toLowerCase())}
    />
  );

  if (isInvalid) {
    return (
      <Tooltip title="该默认规格在当前节点池中无对应节点，请及时调整">
        <div style={INVALID_STYLE}>
          {selectElement}
        </div>
      </Tooltip>
    );
  }

  return selectElement;
};

export default DefaultSpecSelect;
