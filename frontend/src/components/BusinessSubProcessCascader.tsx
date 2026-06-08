/** 业务-子流程级联选择组件 */

import React, { useEffect, useState } from 'react';
import { Cascader } from 'antd';
import { CascadeOption, TagItem } from '../types';
import { businessApi } from '../api/businesses';

interface BusinessSubProcessCascaderProps {
  value?: TagItem | null;
  onChange?: (value: TagItem | null) => void;
  placeholder?: string;
  style?: React.CSSProperties;
}

const BusinessSubProcessCascader: React.FC<BusinessSubProcessCascaderProps> = ({
  value: propValue,
  onChange,
  placeholder = '选择业务 / 子流程',
  style,
}) => {
  const [options, setOptions] = useState<CascadeOption[]>([]);
  const [cascaderValue, setCascaderValue] = useState<number[] | undefined>(undefined);

  useEffect(() => {
    businessApi.getCascadeOptions().then((res: any) => {
      const data = Array.isArray(res) ? res : (res?.data ? (Array.isArray(res.data) ? res.data : []) : []);
      setOptions(data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (propValue !== undefined) {
      if (propValue) {
        if (propValue.sub_process_id) {
          setCascaderValue([propValue.business_id, propValue.sub_process_id]);
        } else {
          setCascaderValue([propValue.business_id]);
        }
      } else {
        setCascaderValue(undefined);
      }
    }
  }, [propValue]);

  const handleChange = (val: (number | string)[] | null) => {
    if (!val || val.length === 0) {
      setCascaderValue(undefined);
      onChange?.(null);
      return;
    }
    const businessId = val[0] as number;
    const subProcessId = val.length > 1 ? (val[1] as number) : null;
    onChange?.({ business_id: businessId, sub_process_id: subProcessId });
    if (propValue === undefined) {
      setCascaderValue(undefined);
    } else {
      setCascaderValue(val as number[]);
    }
  };

  const cascaderOptions = options.map((opt) => {
    const children = opt.children?.map((child) => ({
      value: child.value,
      label: child.label,
    })) || [];
    if (children.length === 0) {
      return {
        value: opt.value,
        label: opt.label,
        isLeaf: true,
      };
    }
    return {
      value: opt.value,
      label: opt.label,
      children,
    };
  });

  return (
    <Cascader
      value={cascaderValue}
      onChange={handleChange}
      options={cascaderOptions}
      placeholder={placeholder}
      style={style || { minWidth: 200 }}
      changeOnSelect
      allowClear
      expandTrigger="hover"
    />
  );
};

export default BusinessSubProcessCascader;
