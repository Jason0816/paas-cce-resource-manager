import React from 'react';

interface SatisfactionRateProps {
  rate: number;
  showPercent?: boolean;
}

const getColor = (rate: number): string => {
  if (rate < 0.6) return '#ff4d4f';
  if (rate < 0.8) return '#fa8c16';
  return '#52c41a';
};

const SatisfactionRate: React.FC<SatisfactionRateProps> = ({ rate, showPercent = true }) => {
  if (rate === 0 && !showPercent) return <span style={{ color: '#999' }}>N/A</span>;

  const color = getColor(rate);
  const percent = Math.round(rate * 100);
  const text = showPercent ? `${percent}%` : String(percent);

  return <span style={{ color, fontWeight: 500 }}>{text}</span>;
};

export default SatisfactionRate;
