/**
 * Beyond Financials - Reusable Service Status Indicator
 *
 * Renders clean, quiet unboxed status text (zero decorative dots or pill clutter).
 */

import React from 'react';
import { ServiceStatusType } from '../../types/services';
import { SERVICE_STATUS_MAP } from '../../data/servicesData';

export interface ServiceStatusBadgeProps {
  status: ServiceStatusType;
  size?: 'sm' | 'md' | 'lg';
  showDescriptionTooltip?: boolean;
}

export const ServiceStatusBadge: React.FC<ServiceStatusBadgeProps> = ({
  status,
  size = 'md',
}) => {
  const config = SERVICE_STATUS_MAP[status] || SERVICE_STATUS_MAP.COMING_SOON;

  const colorClasses =
    config.badgeVariant === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-400'
      : config.badgeVariant === 'blue'
      ? 'text-[#0046AD] dark:text-blue-400'
      : config.badgeVariant === 'amber'
      ? 'text-amber-700 dark:text-amber-400'
      : 'text-slate-600 dark:text-slate-400';

  const sizeClasses =
    size === 'sm' ? 'text-xs' : size === 'lg' ? 'text-sm' : 'text-xs';

  return (
    <span className={`font-semibold whitespace-nowrap ${sizeClasses} ${colorClasses}`}>
      {config.label}
    </span>
  );
};
