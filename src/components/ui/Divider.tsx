import React from 'react';

interface DividerProps {
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

export const Divider: React.FC<DividerProps> = ({
  orientation = 'horizontal',
  className = '',
}) => {
  if (orientation === 'vertical') {
    return <div className={`w-[1px] bg-white/[0.08] self-stretch ${className}`} />;
  }

  return <div className={`h-[1px] w-full bg-white/[0.08] ${className}`} />;
};
