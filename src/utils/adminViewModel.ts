/**
 * Beyond Financials - Phase 11 Administrative Dashboard View Model
 * Pure, deterministic helpers for RBAC navigation visibility, Admin Overview
 * metric aggregation (with zero fabricated values), and operational queue summaries.
 */

import { Permission, UserProfile, UserRole } from '../types/auth';
import { LeadAnalyticsSummary } from '../types/domain';
import { KycQueueSummary } from '../types/kyc';
import { TrialBalanceReport } from '../types/ledger';
import { AdminLoanPortfolioReport } from '../types/loans';
import { AdminBillsSummary } from '../types/bills';
import { AdminInvestmentsSummary } from '../types/investments';
import { SavingsReconciliation, PayoutRequest } from '../types/savingsPayments';

export type AdminDeskId =
  | 'overview'
  | 'kyc'
  | 'wealth'
  | 'ledger'
  | 'loans'
  | 'leads'
  | 'contacts'
  | 'security'
  | 'staff';

export interface AdminNavItem {
  id: AdminDeskId;
  label: string;
  shortLabel: string;
  path: string;
  description: string;
  group: 'command' | 'compliance' | 'finance' | 'operations';
  badgeKey?: 'pendingKyc' | 'pendingWealth' | 'pendingPayouts' | 'pendingLoans' | 'openContacts' | 'securityDenials';
}

export interface AdminNavGroup {
  id: 'command' | 'compliance' | 'finance' | 'operations';
  label: string;
  items: AdminNavItem[];
}

export interface AdminAccessProfile {
  hasAnyAdminAccess: boolean;
  isAdminKeyMode: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  canAccessLeads: boolean;
  canAccessContacts: boolean;
  canAccessSecurityAudit: boolean;
  canAccessKyc: boolean;
  canAccessWealth: boolean;
  canAccessLedger: boolean;
  canAccessLoans: boolean;
  canAccessStaff: boolean;
  canManageStaff: boolean;
  primaryRoleLabel: string;
  accessibleDeskCount: number;
}

export interface WealthSummaryCounts {
  total: number;
  pendingReview: number;
  approved: number;
  resubmissionRequired: number;
  declined: number;
}

export type ContactEnquiryStatus = 'PENDING_REVIEW' | 'ROUTED' | 'RESOLVED';

export interface ContactEnquiryRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string | null;
  category: string;
  subject?: string | null;
  message: string;
  consentAccepted?: boolean;
  status: ContactEnquiryStatus;
  submittedAt: string;
  source?: string;
}

export type DomainFetchStatus = 'idle' | 'loading' | 'loaded' | 'forbidden' | 'error';

export interface AdminOverviewInput {
  access: AdminAccessProfile;
  leads: { status: DomainFetchStatus; data: LeadAnalyticsSummary | null; error?: string | null };
  contacts: { status: DomainFetchStatus; data: ContactEnquiryRecord[] | null; error?: string | null };
  kyc: { status: DomainFetchStatus; data: KycQueueSummary | null; error?: string | null };
  wealth: { status: DomainFetchStatus; data: WealthSummaryCounts | null; error?: string | null };
  trialBalance: { status: DomainFetchStatus; data: TrialBalanceReport | null; error?: string | null };
  payouts: {
    status: DomainFetchStatus;
    data: { payouts: PayoutRequest[]; savingsReconciliation: SavingsReconciliation | null } | null;
    error?: string | null;
  };
  bills: { status: DomainFetchStatus; data: AdminBillsSummary | null; error?: string | null };
  investments: { status: DomainFetchStatus; data: AdminInvestmentsSummary | null; error?: string | null };
  loans: { status: DomainFetchStatus; data: AdminLoanPortfolioReport | null; error?: string | null };
  securityDenials: { status: DomainFetchStatus; count: number | null; error?: string | null };
}

export interface OperationalAlertItem {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  domain: string;
  title: string;
  detail: string;
  actionLabel: string;
  actionPath: string;
}

export interface AdminOverviewSummary {
  /** Sum of pending items across loaded desks; null if no queue desks have loaded data. */
  totalPendingActions: number | null;
  pendingActionDesksCounted: number;
  pendingBreakdown: {
    kyc: number | null;
    wealth: number | null;
    payouts: number | null;
    loans: number | null;
    contacts: number | null;
  };
  reconciliationHealth: {
    allCheckedReconciled: boolean | null;
    checksPassed: number;
    checksTotal: number;
    issues: string[];
  };
  alerts: OperationalAlertItem[];
}

export const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    id: 'overview',
    label: 'Admin Overview',
    shortLabel: 'Overview',
    path: '/admin',
    description: 'Cross-desk operational queues, reconciliation status, and compliance alerts',
    group: 'command',
  },
  {
    id: 'kyc',
    label: 'KYC & Identity',
    shortLabel: 'KYC',
    path: '/admin/kyc',
    description: 'CBN-aligned Tier 0–3 customer dossiers and encrypted document review',
    group: 'compliance',
    badgeKey: 'pendingKyc',
  },
  {
    id: 'wealth',
    label: 'Wealth Pre-Access',
    shortLabel: 'Wealth',
    path: '/admin/wealth',
    description: 'Risk profiling, suitability verification, and regulated wealth pre-access queue',
    group: 'compliance',
    badgeKey: 'pendingWealth',
  },
  {
    id: 'ledger',
    label: 'Treasury & Ledger',
    shortLabel: 'Ledger',
    path: '/admin/ledger',
    description: 'Trial balance, customer wallets, bank payouts, utility bills, and custody',
    group: 'finance',
    badgeKey: 'pendingPayouts',
  },
  {
    id: 'loans',
    label: 'Credit Underwriting',
    shortLabel: 'Loans',
    path: '/admin/loans',
    description: 'Loan applications, affordability review, disbursement, and receivables GL',
    group: 'finance',
    badgeKey: 'pendingLoans',
  },
  {
    id: 'leads',
    label: 'Leads & Waitlist',
    shortLabel: 'Leads',
    path: '/admin/leads',
    description: 'Prospective user acquisition pipeline, attribution, and CSV exports',
    group: 'operations',
  },
  {
    id: 'contacts',
    label: 'Contact Enquiries',
    shortLabel: 'Enquiries',
    path: '/admin/leads?tab=contacts',
    description: 'Inbound customer and partner support enquiries with status triage',
    group: 'operations',
    badgeKey: 'openContacts',
  },
  {
    id: 'security',
    label: 'Security Audit',
    shortLabel: 'Security',
    path: '/admin/leads?tab=security',
    description: 'Authentication telemetry, passkey events, and HTTP 403 access denials',
    group: 'operations',
    badgeKey: 'securityDenials',
  },
  {
    id: 'staff',
    label: 'Staff & Access',
    shortLabel: 'Staff',
    path: '/admin/staff',
    description: 'Staff user directory, single-use invitations, role matrix, and lifecycle controls',
    group: 'operations',
  },
];

/**
 * Mirrors server/middleware/adminAuth.ts access rules for UI navigation & smart API fetching.
 * Backend endpoints always remain the authoritative enforcement boundary.
 */
export function resolveAdminAccess(
  user: Pick<UserProfile, 'roles' | 'permissions'> | null | undefined,
  hasAdminKey: boolean
): AdminAccessProfile {
  const roles = new Set<UserRole>(user?.roles || []);
  const permissions = new Set<Permission>(user?.permissions || []);

  const isSuperAdmin = roles.has(UserRole.SUPER_ADMIN);
  const isAdmin = roles.has(UserRole.ADMIN) || isSuperAdmin;
  const isAdminKeyMode = Boolean(hasAdminKey && !isAdmin);

  const canAccessLeads = Boolean(hasAdminKey || isAdmin);
  const canAccessContacts = Boolean(hasAdminKey || isAdmin);
  const canAccessSecurityAudit = Boolean(
    hasAdminKey ||
      isSuperAdmin ||
      (isAdmin && permissions.has(Permission.SECURITY_AUDIT_VIEW)) ||
      permissions.has(Permission.SECURITY_AUDIT_VIEW)
  );
  const canAccessKyc = Boolean(
    hasAdminKey || isAdmin || permissions.has(Permission.KYC_REVIEW) || roles.has(UserRole.COMPLIANCE)
  );
  const canAccessWealth = canAccessKyc;
  const canAccessLedger = Boolean(
    hasAdminKey ||
      isAdmin ||
      permissions.has(Permission.TRANSACTION_REVIEW) ||
      roles.has(UserRole.FINANCE)
  );
  const canAccessLoans = Boolean(
    hasAdminKey ||
      isAdmin ||
      permissions.has(Permission.LOAN_REVIEW) ||
      roles.has(UserRole.FINANCE)
  );

  const canAccessStaff = Boolean(isAdmin);
  const canManageStaff = Boolean(isSuperAdmin && permissions.has(Permission.ADMIN_MANAGE));

  const deskFlags = [
    canAccessKyc,
    canAccessWealth,
    canAccessLedger,
    canAccessLoans,
    canAccessLeads,
    canAccessSecurityAudit,
    canAccessStaff,
  ];
  const accessibleDeskCount = deskFlags.filter(Boolean).length;
  const hasAnyAdminAccess = accessibleDeskCount > 0;

  let primaryRoleLabel = 'Unauthenticated';
  if (isSuperAdmin) {
    primaryRoleLabel = 'Super Admin';
  } else if (roles.has(UserRole.ADMIN)) {
    primaryRoleLabel = 'Administrator';
  } else if (roles.has(UserRole.COMPLIANCE) && roles.has(UserRole.FINANCE)) {
    primaryRoleLabel = 'Compliance & Finance';
  } else if (roles.has(UserRole.COMPLIANCE) || permissions.has(Permission.KYC_REVIEW)) {
    primaryRoleLabel = 'Compliance Officer';
  } else if (
    roles.has(UserRole.FINANCE) ||
    permissions.has(Permission.TRANSACTION_REVIEW) ||
    permissions.has(Permission.LOAN_REVIEW)
  ) {
    primaryRoleLabel = 'Finance & Credit';
  } else if (hasAdminKey) {
    primaryRoleLabel = 'Access Key Session';
  } else if (user) {
    primaryRoleLabel = 'Standard Account';
  }

  return {
    hasAnyAdminAccess,
    isAdminKeyMode,
    isSuperAdmin,
    isAdmin,
    canAccessLeads,
    canAccessContacts,
    canAccessSecurityAudit,
    canAccessKyc,
    canAccessWealth,
    canAccessLedger,
    canAccessLoans,
    canAccessStaff,
    canManageStaff,
    primaryRoleLabel,
    accessibleDeskCount,
  };
}

export function getVisibleAdminNavGroups(access: AdminAccessProfile): AdminNavGroup[] {
  const canSee = (id: AdminDeskId): boolean => {
    switch (id) {
      case 'overview':
        return true;
      case 'kyc':
        return access.canAccessKyc;
      case 'wealth':
        return access.canAccessWealth;
      case 'ledger':
        return access.canAccessLedger;
      case 'loans':
        return access.canAccessLoans;
      case 'leads':
        return access.canAccessLeads;
      case 'contacts':
        return access.canAccessContacts;
      case 'security':
        return access.canAccessSecurityAudit;
      case 'staff':
        return access.canAccessStaff;
      default:
        return false;
    }
  };

  const groupMeta: Array<{ id: AdminNavGroup['id']; label: string }> = [
    { id: 'command', label: 'Command' },
    { id: 'compliance', label: 'Compliance & Onboarding' },
    { id: 'finance', label: 'Treasury & Credit' },
    { id: 'operations', label: 'Growth & Security' },
  ];

  return groupMeta
    .map((g) => ({
      id: g.id,
      label: g.label,
      items: ALL_ADMIN_NAV_ITEMS.filter((item) => item.group === g.id && canSee(item.id)),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * Aggregates real fetched admin domain payloads into executive queue totals and actionable alerts.
 * Strictly returns `null` for any metric whose source has not loaded or is forbidden — never fabricates zeros.
 */
export function buildAdminOverviewSummary(input: AdminOverviewInput): AdminOverviewSummary {
  const kycPending =
    input.kyc.status === 'loaded' && input.kyc.data ? input.kyc.data.pendingReview : null;
  const wealthPending =
    input.wealth.status === 'loaded' && input.wealth.data ? input.wealth.data.pendingReview : null;
  const payoutsPending =
    input.payouts.status === 'loaded' && input.payouts.data
      ? input.payouts.data.payouts.filter((p) => p.status === 'PENDING_REVIEW').length
      : null;
  const loansPending =
    input.loans.status === 'loaded' && input.loans.data ? input.loans.data.counts.pendingReview : null;
  const openContacts =
    input.contacts.status === 'loaded' && input.contacts.data
      ? input.contacts.data.filter((c) => c.status === 'PENDING_REVIEW' || c.status === 'ROUTED').length
      : null;

  const loadedQueueCounts = [kycPending, wealthPending, payoutsPending, loansPending, openContacts].filter(
    (v): v is number => v !== null
  );

  const totalPendingActions =
    loadedQueueCounts.length > 0
      ? loadedQueueCounts.reduce((acc, cur) => acc + cur, 0)
      : null;

  // Reconciliation checks across loaded financial desks
  const issues: string[] = [];
  let checksTotal = 0;
  let checksPassed = 0;

  if (input.trialBalance.status === 'loaded' && input.trialBalance.data) {
    checksTotal += 1;
    if (input.trialBalance.data.isBalanced) {
      checksPassed += 1;
    } else {
      issues.push('Double-entry General Ledger trial balance reports a non-zero delta.');
    }
  }

  if (input.payouts.status === 'loaded' && input.payouts.data?.savingsReconciliation) {
    checksTotal += 1;
    if (input.payouts.data.savingsReconciliation.isReconciled) {
      checksPassed += 1;
    } else {
      issues.push('Savings Custody sub-ledger has a reconciliation variance.');
    }
  }

  if (input.bills.status === 'loaded' && input.bills.data) {
    checksTotal += 1;
    if (input.bills.data.isReconciled) {
      checksPassed += 1;
    } else {
      issues.push('Utility Bills settlement GL has a variance against completed bills.');
    }
  }

  if (input.investments.status === 'loaded' && input.investments.data) {
    checksTotal += 1;
    if (input.investments.data.isReconciled) {
      checksPassed += 1;
    } else {
      issues.push('Capital Markets Custody GL has a variance against active principal.');
    }
  }

  if (input.loans.status === 'loaded' && input.loans.data) {
    checksTotal += 1;
    if (input.loans.data.reconciliation.isReconciled) {
      checksPassed += 1;
    } else {
      issues.push('Loans Receivable GL does not reconcile 1:1 with active loan principal.');
    }
  }

  const allCheckedReconciled = checksTotal > 0 ? checksPassed === checksTotal : null;

  // Actionable operational alerts derived exclusively from real state
  const alerts: OperationalAlertItem[] = [];

  if (allCheckedReconciled === false) {
    alerts.push({
      id: 'gl-reconciliation-alert',
      severity: 'critical',
      domain: 'Treasury & Accounting',
      title: `${issues.length} Ledger Reconciliation Discrepanc${issues.length === 1 ? 'y' : 'ies'}`,
      detail: issues[0],
      actionLabel: 'Inspect Ledger',
      actionPath: '/admin/ledger',
    });
  }

  if (input.securityDenials.status === 'loaded' && (input.securityDenials.count || 0) > 0) {
    const count = input.securityDenials.count || 0;
    alerts.push({
      id: 'security-denials-alert',
      severity: 'critical',
      domain: 'Security & RBAC',
      title: `${count} Administrative Access Denial${count === 1 ? '' : 's'} Recorded`,
      detail: 'HTTP 403 authorization denials logged in the security audit trail require review.',
      actionLabel: 'Inspect Security Log',
      actionPath: '/admin/leads?tab=security',
    });
  }

  if (kycPending !== null && kycPending > 0) {
    alerts.push({
      id: 'kyc-queue-alert',
      severity: 'warning',
      domain: 'KYC Compliance',
      title: `${kycPending} Customer KYC Dossier${kycPending === 1 ? '' : 's'} Awaiting Review`,
      detail: 'Submitted Tier 2 / Tier 3 dossiers are queued for compliance verification.',
      actionLabel: 'Review KYC Queue',
      actionPath: '/admin/kyc',
    });
  }

  if (payoutsPending !== null && payoutsPending > 0) {
    alerts.push({
      id: 'payout-queue-alert',
      severity: 'warning',
      domain: 'Bank Payouts',
      title: `${payoutsPending} External Bank Payout${payoutsPending === 1 ? '' : 's'} Pending Settlement`,
      detail: 'Funds are held in suspense awaiting verified NIP/bank settlement or rejection.',
      actionLabel: 'Process Payouts',
      actionPath: '/admin/ledger',
    });
  }

  if (loansPending !== null && loansPending > 0) {
    alerts.push({
      id: 'loans-queue-alert',
      severity: 'warning',
      domain: 'Credit Underwriting',
      title: `${loansPending} Loan Application${loansPending === 1 ? '' : 's'} Pending Underwriting`,
      detail: 'Review borrower affordability, KYC tier, and DTI before disbursement.',
      actionLabel: 'Underwrite Loans',
      actionPath: '/admin/loans',
    });
  }

  if (wealthPending !== null && wealthPending > 0) {
    alerts.push({
      id: 'wealth-queue-alert',
      severity: 'info',
      domain: 'Wealth Pre-Access',
      title: `${wealthPending} Wealth Pre-Access Application${wealthPending === 1 ? '' : 's'} Pending`,
      detail: 'Customer suitability profiles and disclosures are ready for compliance sign-off.',
      actionLabel: 'Review Wealth Queue',
      actionPath: '/admin/wealth',
    });
  }

  if (openContacts !== null && openContacts > 0) {
    alerts.push({
      id: 'contacts-queue-alert',
      severity: 'info',
      domain: 'Customer Enquiries',
      title: `${openContacts} Open Contact Enquir${openContacts === 1 ? 'y' : 'ies'}`,
      detail: 'New or in-progress inbound enquiries awaiting administrative follow-up.',
      actionLabel: 'Open Enquiries',
      actionPath: '/admin/leads?tab=contacts',
    });
  }

  return {
    totalPendingActions,
    pendingActionDesksCounted: loadedQueueCounts.length,
    pendingBreakdown: {
      kyc: kycPending,
      wealth: wealthPending,
      payouts: payoutsPending,
      loans: loansPending,
      contacts: openContacts,
    },
    reconciliationHealth: {
      allCheckedReconciled,
      checksPassed,
      checksTotal,
      issues,
    },
    alerts,
  };
}

export function formatAdminTimestamp(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatAdminDate(iso?: string | null): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleDateString('en-NG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
