import React from 'react';
import { ShieldAlert, ShieldCheck, CheckCircle2, Clock, XCircle, CircleDashed } from 'lucide-react';
import { Badge, BadgeVariant } from '../../ui/Badge';
import { Card } from '../../ui/Card';
import { KycDossier } from '../../../types/kyc';
import {
  VerificationMatrixState,
  buildKycVerificationMatrix,
} from '../../../utils/kycViewModel';

interface KycSubmittedVsVerifiedCardProps {
  dossier: KycDossier;
}

function matrixStateMeta(state: VerificationMatrixState): {
  label: string;
  variant: BadgeVariant;
  Icon: React.ComponentType<{ className?: string }>;
  iconClass: string;
} {
  switch (state) {
    case 'INDEPENDENTLY_VERIFIED':
      return {
        label: 'Verified',
        variant: 'emerald',
        Icon: CheckCircle2,
        iconClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'SUBMITTED_PENDING':
      return {
        label: 'Submitted · Pending Verification',
        variant: 'amber',
        Icon: Clock,
        iconClass: 'text-amber-600 dark:text-amber-400',
      };
    case 'FAILED_OR_REJECTED':
      return {
        label: 'Action Required',
        variant: 'danger',
        Icon: XCircle,
        iconClass: 'text-rose-600 dark:text-rose-400',
      };
    default:
      return {
        label: 'Not Submitted',
        variant: 'slate',
        Icon: CircleDashed,
        iconClass: 'text-slate-400 dark:text-slate-500',
      };
  }
}

export const KycSubmittedVsVerifiedCard: React.FC<KycSubmittedVsVerifiedCardProps> = ({
  dossier,
}) => {
  const rows = buildKycVerificationMatrix(dossier);

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#0046AD] dark:text-blue-400 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#001B40] dark:text-white">
              Customer-Submitted vs. Independently Verified Status
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
              Submitting an identifier or uploading a document records it securely in your encrypted dossier, but does not by itself mean independent verification is complete.
            </p>
          </div>
        </div>
      </div>

      {/* Desktop Column Headers */}
      <div className="hidden md:grid md:grid-cols-12 gap-4 px-3.5 py-2 text-[11px] font-bold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-[#081020] rounded-xl border border-slate-200/70 dark:border-slate-800">
        <div className="col-span-4">Identity Record</div>
        <div className="col-span-3">Customer Submission</div>
        <div className="col-span-3">Independent Verification</div>
        <div className="col-span-2 text-right">Status</div>
      </div>

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row) => {
          const meta = matrixStateMeta(row.state);
          const Icon = meta.Icon;

          return (
            <li
              key={row.key}
              className="py-3.5 px-1 md:px-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 md:gap-4 items-start md:items-center"
            >
              <div className="md:col-span-4 flex items-start gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${meta.iconClass}`} aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#001B40] dark:text-white">
                    {row.label}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Required for {row.requiredFor}
                  </div>
                </div>
              </div>

              <div className="md:col-span-3 text-xs">
                <span className="md:hidden text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  Customer Submission:
                </span>
                <span className="text-slate-800 dark:text-slate-200 font-medium break-words">
                  {row.submittedSummary}
                </span>
              </div>

              <div className="md:col-span-3 text-xs">
                <span className="md:hidden text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                  Independent Verification:
                </span>
                <span
                  className={
                    row.state === 'INDEPENDENTLY_VERIFIED'
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : row.state === 'FAILED_OR_REJECTED'
                        ? 'text-rose-700 dark:text-rose-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-300'
                  }
                >
                  {row.verificationSummary}
                </span>
                {row.detailNote && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    {row.detailNote}
                  </p>
                )}
              </div>

              <div className="md:col-span-2 flex md:justify-end">
                <Badge variant={meta.variant} size="sm" dot>
                  {meta.label}
                </Badge>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
        <ShieldAlert className="w-4 h-4 text-[#0046AD] dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Automated biometric liveness capture is not enabled in-browser. Uploaded Government IDs, portrait selfies, and address documents are encrypted with AES-256-GCM and reviewed by our compliance team before tier limits are raised.
        </p>
      </div>
    </Card>
  );
};
