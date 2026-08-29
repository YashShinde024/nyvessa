import React from 'react';
import {
  Utensils,
  Car,
  ShoppingBag,
  Zap,
  Film,
  HeartPulse,
  TrendingUp,
  ArrowLeftRight,
  MoreHorizontal,
  Briefcase,
  Laptop,
  BadgePercent,
  PlusCircle,
  HelpCircle,
  LucideProps,
} from 'lucide-react';

interface IconRendererProps extends LucideProps {
  name: string;
}

const iconMap: Record<string, React.FC<LucideProps>> = {
  Utensils,
  Car,
  ShoppingBag,
  Zap,
  Film,
  HeartPulse,
  TrendingUp,
  ArrowLeftRight,
  MoreHorizontal,
  Briefcase,
  Laptop,
  BadgePercent,
  PlusCircle,
};

export const CategoryIcon: React.FC<IconRendererProps> = ({ name, ...props }) => {
  const Component = iconMap[name] || HelpCircle;
  return <Component {...props} />;
};
