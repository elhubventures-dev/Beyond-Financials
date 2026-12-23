/**
 * Beyond Financials - Frontend Utility Bills & Payments Types (Step 6)
 */

export type BillCategory = 'AIRTIME' | 'DATA' | 'ELECTRICITY' | 'CABLE_TV';
export type BillPaymentStatus = 'COMPLETED' | 'REFUNDED';

export interface BillerPlanDefinition {
  code: string;
  name: string;
  description: string;
  amountKobo: number;
}

export interface BillerDefinition {
  code: string;
  name: string;
  category: BillCategory;
  identifierLabel: string;
  identifierPlaceholder: string;
  feeKobo: number;
  minAmountKobo: number;
  maxAmountKobo: number;
  hasFixedPlans: boolean;
  plans?: BillerPlanDefinition[];
}

export interface BillPaymentRecord {
  id: string;
  reference: string;
  userId: string;
  walletAccountId: string;
  category: BillCategory;
  billerCode: string;
  billerName: string;
  planCode: string | null;
  planName: string | null;
  customerIdentifier: string;
  customerLabel: string | null;
  currency: 'NGN';
  amountKobo: number;
  feeKobo: number;
  totalDebitKobo: number;
  status: BillPaymentStatus;
  fulfillmentToken: string | null;
  unitsDescription: string | null;
  ledgerTransactionId: string;
  refundTransactionId: string | null;
  refundReason: string | null;
  refundedBy: string | null;
  refundedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SavedBillerRecord {
  id: string;
  userId: string;
  category: BillCategory;
  billerCode: string;
  billerName: string;
  customerIdentifier: string;
  nickname: string;
  createdAt: string;
}

export interface CustomerBillsOverview {
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  catalog: BillerDefinition[];
  savedBillers: SavedBillerRecord[];
  recentBills: BillPaymentRecord[];
}

export interface AdminBillsSummary {
  totalCompletedCount: number;
  totalRefundedCount: number;
  totalBillVolumeKobo: number;
  totalFeesEarnedKobo: number;
  billSettlementGlKobo: number;
  isReconciled: boolean;
  bills: BillPaymentRecord[];
}

export function formatBillCategoryLabel(category: BillCategory): string {
  switch (category) {
    case 'AIRTIME':
      return 'Airtime';
    case 'DATA':
      return 'Mobile Data';
    case 'ELECTRICITY':
      return 'Electricity';
    case 'CABLE_TV':
      return 'Cable TV';
    default:
      return category;
  }
}
