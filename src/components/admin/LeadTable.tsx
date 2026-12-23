/**
 * Beyond Financials - High-Contrast Desktop Lead Table
 *
 * Scannable desktop table with full light & dark theme parity and clean unboxed metadata.
 */

import React from 'react';
import { ChevronRight, Mail, Loader2 } from 'lucide-react';
import { Badge } from '../ui/Badge';
import { WaitlistLead, LeadStatus } from '../../types/domain';
import { formatAdminDate } from '../../utils/adminViewModel';

interface LeadTableProps {
  leads: WaitlistLead[];
  isLoading: boolean;
  onSelectLead: (lead: WaitlistLead) => void;
  onQuickStatusChange?: (leadId: string, status: LeadStatus) => void;
}

export const LeadTable: React.FC<LeadTableProps> = ({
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
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl py-14 px-6 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#0046AD] dark:text-blue-400" />
        <p className="text-xs font-medium">Retrieving prospective acquisition leads...</p>
      </div>
    );
  }

  if (leads.length === 0) {
    return (
      <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl p-12 text-center space-y-2.5">
        <div className="w-11 h-11 bg-slate-100 dark:bg-slate-800 text-slate-400 rounded-full flex items-center justify-center mx-auto">
          <Mail className="w-5 h-5" />
        </div>
        <h4 className="text-sm font-bold font-display text-[#001B40] dark:text-white">
          No matching leads found
        </h4>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
          Try adjusting your search criteria or clearing active filters to view all registered waitlist records.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-50/90 dark:bg-[#081020] border-b border-slate-200/80 dark:border-slate-800 text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
              <th className="py-3 px-4">Prospect</th>
              <th className="py-3 px-4">Contact</th>
              <th className="py-3 px-4">Interest</th>
              <th className="py-3 px-4">Source</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Submitted</th>
              <th className="py-3 px-4 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs text-slate-700 dark:text-slate-200">
            {leads.map((lead) => (
              <tr
                key={lead.id}
                onClick={() => onSelectLead(lead)}
                className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors cursor-pointer group"
              >
                <td className="py-3.5 px-4">
                  <div className="font-semibold text-[#001B40] dark:text-white group-hover:text-[#0046AD] dark:group-hover:text-blue-400">
                    {lead.firstName} {lead.lastName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                    {lead.id} ·{' '}
                    <span className="font-sans capitalize">
                      {lead.customerSegment?.replace(/_/g, ' ') || 'individual'}
                    </span>
                  </div>
                </td>

                <td className="py-3.5 px-4">
                  <div className="text-[#001B40] dark:text-slate-100 font-medium">{lead.email}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    {lead.phoneNumber || 'No phone provided'}
                  </div>
                </td>

                <td className="py-3.5 px-4">
                  <div className="font-semibold text-[#001B40] dark:text-slate-100">
                    {lead.primaryInterest}
                  </div>
                  {lead.interests.length > 1 && (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                      +{lead.interests.length - 1} other product{lead.interests.length > 2 ? 's' : ''}
                    </div>
                  )}
                </td>

                <td className="py-3.5 px-4">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-200 capitalize">
                    {lead.source.toLowerCase().replace(/_/g, ' ')}
                  </div>
                  {lead.utmCampaign && (
                    <div
                      className="text-[11px] text-[#0046AD] dark:text-blue-400 font-mono mt-0.5 truncate max-w-[140px]"
                      title={lead.utmCampaign}
                    >
                      {lead.utmCampaign}
                    </div>
                  )}
                </td>

                <td className="py-3.5 px-4 whitespace-nowrap">{getStatusBadge(lead.status)}</td>

                <td className="py-3.5 px-4 text-slate-500 dark:text-slate-400 whitespace-nowrap font-mono tabular-nums">
                  {formatAdminDate(lead.createdAt)}
                </td>

                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <span className="inline-flex items-center text-xs font-semibold text-[#0046AD] dark:text-blue-400 gap-1">
                    <span>Details</span>
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
