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
    return <div aria-hidden="true" className={`w-[1px] bg-[var(--border-subtle)] self-stretch ${className}`} />;
  }

  return <div aria-hidden="true" className={`h-[1px] w-full bg-[var(--border-subtle)] ${className}`} />;
};
