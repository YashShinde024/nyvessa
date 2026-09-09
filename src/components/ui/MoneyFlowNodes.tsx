import React from 'react';
import { motion } from 'motion/react';
import { formatMoney } from '../../utils/formatters';
import { triggerHaptic } from '../../utils/haptics';
import { prefersReducedMotion } from '../../styles/motion';

export interface FlowNodeItem {
  id: string;
  label: string;
  value: number;
  prefix?: string;
  tone?: 'primary' | 'income' | 'expense' | 'transfer' | 'neutral';
  secondaryText?: string;
}

interface MoneyFlowNodesProps {
  nodes: FlowNodeItem[];
  activeId?: string;
  onSelectNode?: (id: string) => void;
  className?: string;
}

/**
 * Signature MoneyFlowNodes — Vector-drawn dynamic financial pipeline.
 * Replaces boxes and disconnected cards with fluid paths, glowing orbital nodes,
 * and animated directional energy flow.
 */
export const MoneyFlowNodes: React.FC<MoneyFlowNodesProps> = ({
  nodes,
  activeId,
  onSelectNode,
  className = '',
}) => {
  const reduce = prefersReducedMotion();

  if (nodes.length === 0) return null;

  return (
    <div className={`relative w-full overflow-hidden ${className}`}>
      {/* SVG Pipeline Canvas */}
      <div className="relative py-2 px-1">
        <svg
          viewBox="0 0 340 76"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-auto overflow-visible"
          role="img"
          aria-label="Money flow diagram"
        >
          <defs>
            <linearGradient id="flowLineGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.4" />
              <stop offset="50%" stopColor="var(--color-accent)" stopOpacity="0.9" />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.4" />
            </linearGradient>
            <filter id="nodeGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Continuous flowing organic curve between nodes */}
          <path
            d="M 28 38 C 90 20, 130 54, 180 38 S 270 20, 312 38"
            stroke="var(--border-subtle)"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />

          <path
            d="M 28 38 C 90 20, 130 54, 180 38 S 270 20, 312 38"
            stroke="url(#flowLineGrad)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray="6 8"
            fill="none"
            className={reduce ? '' : 'nyvessa-flow-dash'}
          />

          {/* Node Orbit Circles */}
          {nodes.map((node, index) => {
            const count = Math.max(1, nodes.length - 1);
            const cx = 28 + (index / count) * (312 - 28);
            const cy = 38 + (index % 2 === 1 ? 6 : -4);
            const isActive = activeId === node.id;
            const isIncome = node.tone === 'income';
            const isExpense = node.tone === 'expense';
            const nodeColor = isIncome
              ? 'var(--color-income, #059669)'
              : isExpense
              ? 'var(--color-expense, #E11D48)'
              : 'var(--color-accent, #008F7A)';

            return (
              <g
                key={node.id}
                onClick={() => {
                  if (onSelectNode) {
                    triggerHaptic('selection');
                    onSelectNode(node.id);
                  }
                }}
                className="cursor-pointer group"
                tabIndex={0}
                role="button"
                aria-label={`${node.label}: ${node.prefix || ''}${formatMoney(node.value)}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (onSelectNode) onSelectNode(node.id);
                  }
                }}
              >
                {/* Orbital aura when active */}
                {isActive && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={18}
                    fill={nodeColor}
                    fillOpacity="0.16"
                    className="animate-pulse"
                  />
                )}
                {/* Outer ring */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={12}
                  fill="var(--bg-surface-elevated)"
                  stroke={nodeColor}
                  strokeWidth={isActive ? '2.5' : '1.8'}
                  filter={isActive ? 'url(#nodeGlow)' : undefined}
                  className="transition-all duration-200"
                />
                {/* Center Core dot */}
                <circle
                  cx={cx}
                  cy={cy}
                  r={4.5}
                  fill={nodeColor}
                  className="transition-transform group-active:scale-125"
                />
              </g>
            );
          })}
        </svg>

        {/* Labels underneath the vector pipeline */}
        <div
          className="grid gap-1 mt-1 text-center"
          style={{ gridTemplateColumns: `repeat(${nodes.length}, minmax(0, 1fr))` }}
        >
          {nodes.map((node) => {
            const isActive = activeId === node.id;
            const isIncome = node.tone === 'income';
            const isExpense = node.tone === 'expense';
            const textColor = isIncome
              ? 'text-emerald-600 dark:text-emerald-400'
              : isExpense
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-[var(--text-primary)]';

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => {
                  if (onSelectNode) {
                    triggerHaptic('selection');
                    onSelectNode(node.id);
                  }
                }}
                className={`py-1.5 px-1 rounded-xl transition-all ${
                  isActive ? 'bg-[var(--color-accent-muted)]' : 'active:bg-[var(--bg-surface-2)]'
                }`}
              >
                <span className="block text-[10.5px] font-bold uppercase tracking-wider text-[var(--text-tertiary)] truncate">
                  {node.label}
                </span>
                <span className={`block text-[13px] font-bold tabular-nums truncate ${textColor}`}>
                  {node.prefix || ''}{formatMoney(node.value)}
                </span>
                {node.secondaryText && (
                  <span className="block text-[10px] text-[var(--text-tertiary)] truncate">
                    {node.secondaryText}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
