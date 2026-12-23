/**
 * Beyond Financials - Responsive Mobile & Tablet Lead Card List
 *
 * Touch-friendly stacked card layout with full light & dark theme parity.
 */

import React from 'react';
import { Mail, Phone, ChevronRight } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { WaitlistLead, LeadStatus } from '../../types/domain';
import { formatAdminDate } from '../../utils/adminViewModel';

interface LeadCardListProps {
  leads: WaitlistLead[];
  isLoading: boolean;
  onSelectLead: (lead: WaitlistLead) => void;
}

export const LeadCardList: React.FC<LeadCardListProps> = ({
  leads,
  isLoading,
  onSelectLead,
}) => {
  const getStatusBadge = (status: LeadStatus) => {
    switch (status) {
      case 'NEW':
        return <Badge variant="blue" size="sm">New</Badge>;
      case 'CONTACTED':
        return <Badge variant="warning" size="sm">Contacted</Badge>;
      case 'QUALIFIED':
        return <Badge variant="info" size="sm">Qualified</Badge>;
      case 'CONVERTED':
        return <Badge variant="success" size="sm">Converted</Badge>;
      case 'UNSUBSCRIBED':
        return <Badge variant="default" size="sm">Opt-Out</Badge>;
      default:
        return <Badge variant="default" size="sm">{status}</Badge>;
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-28 bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl animate-pulse"
          />
        ))}
      </div>
    );
  }

  if (leads.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
        <Mail className="w-7 h-7 text-slate-400 mx-auto" />
        <p className="text-sm font-bold text-[#001B40] dark:text-white">No matching leads found</p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Try adjusting your search or active filters.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {leads.map((lead) => (
        <button
          type="button"
          key={lead.id}
          onClick={() => onSelectLead(lead)}
          className="w-full text-left bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-2xs hover:border-[#0046AD]/50 dark:hover:border-blue-500/50 transition-colors cursor-pointer space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-[#001B40] dark:text-white truncate">
                {lead.firstName} {lead.lastName}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5 truncate">
                {lead.id} · {formatAdminDate(lead.createdAt)}
              </p>
            </div>
            {getStatusBadge(lead.status)}
          </div>

          <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-[#081020] p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/80">
            <div className="flex items-center gap-2 min-w-0">
              <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate">{lead.email}</span>
            </div>
            {lead.phoneNumber && (
              <div className="flex items-center gap-2">
                <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span className="font-mono">{lead.phoneNumber}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1 text-xs text-slate-500 dark:text-slate-400">
            <div className="truncate">
              <span className="font-semibold text-[#001B40] dark:text-slate-200">
                {lead.primaryInterest}
              </span>
              <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
              <span className="capitalize">{lead.source.toLowerCase().replace(/_/g, ' ')}</span>
            </div>
            <span className="inline-flex items-center text-[#0046AD] dark:text-blue-400 font-semibold gap-0.5 shrink-0">
              Inspect <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>
      ))}
    </div>
  );
};
