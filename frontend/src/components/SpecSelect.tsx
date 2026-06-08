/** 规格选择下拉框 */

import React from 'react';
import { Select, Tag } from 'antd';
import { Spec } from '../types';

const TYPE_COLOR_MAP: Record<string, string> = { CPU: 'blue', GPU: 'green', NPU: 'orange' };

function buildSpecLabel(spec: Spec): string {
  const base = `${spec.name} (CPU: ${spec.cpu_cores}核, 内存: ${spec.memory_gb}GB)`;
  if ((spec.type === 'GPU' || spec.type === 'NPU') && spec.card_model && spec.card_count) {
    return `${base}, ${spec.card_model} ×${spec.card_count}`;
  }
  return base;
}

interface SpecSelectProps {
  value?: string | null;
  onChange?: (spec: string | null) => void;
  specs: Spec[];
  placeholder?: string;
}

const SpecSelect: React.FC<SpecSelectProps> = ({ value, onChange, specs, placeholder = '选择规格' }) => {
  return (
    <Select
      value={value}
      onChange={onChange}
      style={{ minWidth: 200 }}
      placeholder={placeholder}
      showSearch
      optionFilterProp="label"
      options={specs.map((s) => ({ label: buildSpecLabel(s), value: s.name }))}
      optionRender={(option) => {
        const spec = specs.find((s) => s.name === option.value);
        return (
          <span>
            {option.label}
            {spec?.type && <Tag color={TYPE_COLOR_MAP[spec.type] || 'default'} style={{ marginLeft: 6, fontSize: 10 }}>{spec.type}</Tag>}
          </span>
        );
      }}
      allowClear
    />
  );
};

export default SpecSelect;
