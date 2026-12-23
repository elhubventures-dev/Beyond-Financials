import React from 'react';
import { Download, FileText, RefreshCw, AlertCircle } from 'lucide-react';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import {
  KYC_DOCUMENT_LABELS,
  KycDocumentMetadata,
  KycDossier,
} from '../../../types/kyc';

interface KycDocumentVaultProps {
  dossier: KycDossier;
  downloadingDocId: string | null;
  onRefresh: () => void;
  onDownloadDocument: (doc: KycDocumentMetadata) => void;
}

export const KycDocumentVault: React.FC<KycDocumentVaultProps> = ({
  dossier,
  downloadingDocId,
  onRefresh,
  onDownloadDocument,
}) => {
  return (
    <Card padding="md" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="text-base font-bold text-[#001B40] dark:text-white">
            Encrypted KYC Vault ({dossier.documents.length}{' '}
            {dossier.documents.length === 1 ? 'Document' : 'Documents'})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Files are encrypted at rest with AES-256-GCM and accessible only to you and authorized compliance reviewers.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Refresh Status
        </Button>
      </div>

      {dossier.documents.length > 0 ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
          {dossier.documents.map((doc) => (
            <li
              key={doc.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#091224] hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {KYC_DOCUMENT_LABELS[doc.documentType]}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono tabular-nums">
                    {doc.fileName} · {(doc.fileSizeBytes / 1024).toFixed(1)} KB · Uploaded{' '}
                    {new Date(doc.uploadedAt).toLocaleDateString('en-NG')}
                  </div>
                  {doc.status === 'REJECTED' && doc.rejectionReason && (
                    <div className="inline-flex items-start gap-1.5 text-xs text-rose-700 dark:text-rose-400 font-medium pt-0.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>Reviewer note: {doc.rejectionReason}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-center">
                <Badge
                  variant={
                    doc.status === 'VERIFIED'
                      ? 'emerald'
                      : doc.status === 'REJECTED'
                        ? 'danger'
                        : 'amber'
                  }
                  size="sm"
                  dot
                >
                  {doc.status === 'PENDING' ? 'Pending Review' : doc.status}
                </Badge>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  isLoading={downloadingDocId === doc.id}
                  onClick={() => onDownloadDocument(doc)}
                  leftIcon={<Download className="w-3.5 h-3.5" />}
                >
                  Download
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          compact
          icon={<FileText className="w-5 h-5" />}
          title="No KYC documents uploaded yet"
          description="Upload your Government Photo ID, Portrait Selfie, or Proof of Address in the steps above."
        />
      )}

      {dossier.verifications.length > 0 && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div>
            <h3 className="text-xs font-bold text-[#001B40] dark:text-white">
              Recorded Identity Verification Checks
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Audit log of submitted identifier checks and provider or manual compliance review status.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {dossier.verifications.slice(0, 6).map((v) => (
              <div
                key={v.id}
                className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#081020] border border-slate-200/80 dark:border-slate-800 flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {v.verificationType} ({v.maskedIdentifier || 'Masked'})
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                    Channel: {v.provider} · {new Date(v.createdAt).toLocaleDateString('en-NG')}
                  </div>
                  {v.failureReason && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-400 font-medium">
                      {v.failureReason}
                    </p>
                  )}
                </div>
                <Badge
                  variant={
                    v.status === 'VERIFIED'
                      ? 'emerald'
                      : v.status === 'FAILED'
                        ? 'danger'
                        : 'amber'
                  }
                  size="sm"
                >
                  {v.status.replace(/_/g, ' ')}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
};
