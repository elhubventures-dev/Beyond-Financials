/**
 * Beyond Financials - Lead Detail Inspector & Status Management Drawer
 *
 * Provides full acquisition profile inspection, UTM attribution breakdown,
 * and server-validated status transitions with full light & dark theme parity.
 */

import React, { useEffect, useState } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { WaitlistLead, LeadStatus } from '../../types/domain';
import { formatAdminTimestamp, formatAdminDate } from '../../utils/adminViewModel';
import {
  Mail,
  Globe,
  Tag,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Edit3,
  Save,
  Sparkles,
} from 'lucide-react';

interface LeadDetailDrawerProps {
  lead: WaitlistLead | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusUpdate: (leadId: string, newStatus: LeadStatus, note?: string) => Promise<void>;
  onNotesUpdate: (leadId: string, notes: string) => Promise<void>;
}

export const LeadDetailDrawer: React.FC<LeadDetailDrawerProps> = ({
  lead,
  isOpen,
  onClose,
  onStatusUpdate,
  onNotesUpdate,
}) => {
  const [selectedStatus, setSelectedStatus] = useState<LeadStatus>(lead?.status || 'NEW');
  const [statusNote, setStatusNote] = useState<string>(lead?.statusNotes || '');
  const [adminNotes, setAdminNotes] = useState<string>(lead?.notes || '');
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [isUpdatingNotes, setIsUpdatingNotes] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!lead) return;
    setSelectedStatus(lead.status);
    setStatusNote(lead.statusNotes || '');
    setAdminNotes(lead.notes || '');
    setFeedbackMessage(null);
  }, [lead?.id, lead?.status, lead?.statusNotes, lead?.notes]);

  if (!lead) return null;

  const handleSaveStatus = async () => {
    setIsUpdatingStatus(true);
    setFeedbackMessage(null);
    try {
      await onStatusUpdate(lead.id, selectedStatus, statusNote);
      setFeedbackMessage({
        type: 'success',
        text: `Status successfully updated to ${selectedStatus}.`,
      });
    } catch (err: any) {
      setFeedbackMessage({
        type: 'error',
        text: err?.message || 'Failed to update status.',
      });
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleSaveNotes = async () => {
    setIsUpdatingNotes(true);
    setFeedbackMessage(null);
    try {
      await onNotesUpdate(lead.id, adminNotes);
      setFeedbackMessage({
        type: 'success',
        text: 'Internal administrative notes saved.',
      });
    } catch (err: any) {
      setFeedbackMessage({
        type: 'error',
        text: err?.message || 'Failed to update notes.',
      });
    } finally {
      setIsUpdatingNotes(false);
    }
  };

  const getStatusBadge = (status: LeadStatus) => {
    switch (status) {
      case 'NEW':
        return <Badge variant="blue" size="sm">New Lead</Badge>;
      case 'CONTACTED':
        return <Badge variant="warning" size="sm">Contacted</Badge>;
      case 'QUALIFIED':
        return <Badge variant="info" size="sm">Qualified</Badge>;
      case 'CONVERTED':
        return <Badge variant="success" size="sm">Converted</Badge>;
      case 'UNSUBSCRIBED':
        return <Badge variant="default" size="sm">Unsubscribed</Badge>;
      default:
        return <Badge variant="default" size="sm">{status}</Badge>;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${lead.firstName} ${lead.lastName}`}
      subtitle={`Acquisition Reference: ${lead.id}`}
      maxWidth="lg"
    >
      <div className="space-y-5">
        {/* Feedback Alert */}
        {feedbackMessage && (
          <div
            className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
              feedbackMessage.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-900'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-900'
            }`}
          >
            {feedbackMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            )}
            <span>{feedbackMessage.text}</span>
          </div>
        )}

        {/* Top Header Summary */}
        <div className="bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-bold font-display text-[#001B40] dark:text-white">
                {lead.firstName} {lead.lastName}
              </span>
              {getStatusBadge(lead.status)}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Segment:{' '}
              <strong className="capitalize text-[#001B40] dark:text-slate-200">
                {lead.customerSegment?.replace(/_/g, ' ') || 'individual'}
              </strong>{' '}
              · Country:{' '}
              <strong className="text-[#001B40] dark:text-slate-200">{lead.country || 'NG'}</strong>
            </p>
          </div>

          <div className="sm:text-right text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5 font-mono tabular-nums">
            <div>
              Registered:{' '}
              <strong className="text-[#001B40] dark:text-slate-200">
                {formatAdminTimestamp(lead.createdAt)}
              </strong>
            </div>
            <div>
              Updated:{' '}
              <strong className="text-[#001B40] dark:text-slate-200">
                {formatAdminTimestamp(lead.updatedAt)}
              </strong>
            </div>
          </div>
        </div>

        {/* 2-Column Grid: Contact & Status */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Contact Details */}
          <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#001B40] dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
              Contact Information
            </h4>

            <div className="space-y-2 text-xs">
              <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                  Email Address
                </span>
                <span className="font-mono text-[#001B40] dark:text-slate-100 font-medium break-all">
                  {lead.email}
                </span>
              </div>

              <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                  Phone Number
                </span>
                <span className="font-mono text-[#001B40] dark:text-slate-100 font-medium">
                  {lead.phoneNumber || 'Not provided'}
                </span>
              </div>

              <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
                <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                  Consent Verification
                </span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Opt-in recorded {formatAdminDate(lead.consentRecordedAt)}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Status Lifecycle Controller */}
          <div className="bg-white dark:bg-[#0C172B] border border-blue-200/80 dark:border-blue-900/60 rounded-xl p-4 space-y-3">
            <h4 className="text-xs font-bold text-[#0046AD] dark:text-blue-300 uppercase tracking-wider flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Manage Lead Status
            </h4>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Controlled Lifecycle Status
                </label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value as LeadStatus)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold text-[#001B40] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                >
                  <option value="NEW">NEW - Newly registered lead</option>
                  <option value="CONTACTED">CONTACTED - Outreach commenced</option>
                  <option value="QUALIFIED">QUALIFIED - High readiness / validated need</option>
                  <option value="CONVERTED">CONVERTED - Early access invitation issued</option>
                  <option value="UNSUBSCRIBED">UNSUBSCRIBED - Opted out</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Status Transition Note (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Sent early discovery survey link..."
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
                />
              </div>

              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveStatus}
                isLoading={isUpdatingStatus}
                className="w-full"
                rightIcon={<Save className="w-3.5 h-3.5" />}
              >
                Update Lead Status
              </Button>
            </div>
          </div>
        </div>

        {/* Product Interests & Expressed Demand */}
        <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <h4 className="text-xs font-bold text-[#001B40] dark:text-white uppercase tracking-wider flex items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-[#0046AD] dark:text-blue-400" />
            Product Interests &amp; Intent
          </h4>

          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="blue" size="md">
              Primary: {lead.primaryInterest}
            </Badge>
            {lead.interests.map((int, i) => (
              <span
                key={`${int}-${i}`}
                className="px-2.5 py-1 bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                {int}
              </span>
            ))}
          </div>
        </div>

        {/* Marketing Attribution & Inbound Metadata */}
        <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <h4 className="text-xs font-bold text-[#001B40] dark:text-white uppercase tracking-wider flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Acquisition Attribution
          </h4>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">Source</span>
              <span className="font-mono font-medium text-[#001B40] dark:text-slate-100">
                {lead.source}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                Landing Page
              </span>
              <span
                className="font-mono font-medium text-[#001B40] dark:text-slate-100 truncate block"
                title={lead.landingPage || '/'}
              >
                {lead.landingPage || '/'}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                UTM Campaign
              </span>
              <span className="font-mono font-medium text-[#001B40] dark:text-slate-100 truncate block">
                {lead.utmCampaign || 'None'}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50 dark:bg-[#081020] rounded-lg border border-slate-100 dark:border-slate-800/80">
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">
                Referral Code
              </span>
              <span className="font-mono font-medium text-[#001B40] dark:text-slate-100">
                {lead.referralCode || 'None'}
              </span>
            </div>
          </div>
        </div>

        {/* Administrative Internal Notes */}
        <div className="bg-white dark:bg-[#0C172B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-[#001B40] dark:text-white uppercase tracking-wider flex items-center gap-1.5">
              <Edit3 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              Administrative Internal Notes
            </h4>
            <Button
              variant="outline"
              size="sm"
              onClick={handleSaveNotes}
              isLoading={isUpdatingNotes}
              rightIcon={<Save className="w-3 h-3" />}
            >
              Save Notes
            </Button>
          </div>

          <textarea
            rows={3}
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            placeholder="Add internal notes about lead requirements, conversation points, or onboarding priority..."
            className="w-full p-3 bg-slate-50 dark:bg-[#081020] border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-[#001B40] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0046AD]"
          />
        </div>

        {/* Data Privacy Disclaimer */}
        <div className="p-3 bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 rounded-xl text-[11px] text-slate-500 dark:text-slate-400 flex items-start gap-2">
          <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-slate-700 dark:text-slate-300">Data Privacy Rule:</strong>{' '}
            Waitlist records strictly contain non-sensitive acquisition leads. Sensitive financial
            credentials (BVN, NIN, PINs, passwords) are prohibited.
          </span>
        </div>

        {/* Action Footer */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end">
          <Button variant="ghost" size="md" onClick={onClose}>
            Close Detail
          </Button>
        </div>
      </div>
    </Modal>
  );
};
