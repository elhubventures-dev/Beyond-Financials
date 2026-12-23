/**
 * Beyond Financials - Everyday Utility Bills & Payments Domain Types (Step 6)
 *
 * Covers Nigerian Airtime, Mobile Data, Electricity (DISCOs), and Cable TV payments.
 * All amounts and convenience fees are represented in exact integer kobo.
 */

export enum BillCategory {
  AIRTIME = 'AIRTIME',
  DATA = 'DATA',
  ELECTRICITY = 'ELECTRICITY',
  CABLE_TV = 'CABLE_TV',
}

export enum BillPaymentStatus {
  COMPLETED = 'COMPLETED',
  REFUNDED = 'REFUNDED',
}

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

export const BILLER_CATALOG: ReadonlyArray<BillerDefinition> = [
  // AIRTIME (₦0 fee)
  {
    code: 'MTN_AIRTIME',
    name: 'MTN Nigeria Airtime',
    category: BillCategory.AIRTIME,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08031234567',
    feeKobo: 0,
    minAmountKobo: 10_000, // ₦100
    maxAmountKobo: 5_000_000, // ₦50,000
    hasFixedPlans: false,
  },
  {
    code: 'AIRTEL_AIRTIME',
    name: 'Airtel Nigeria Airtime',
    category: BillCategory.AIRTIME,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08021234567',
    feeKobo: 0,
    minAmountKobo: 10_000,
    maxAmountKobo: 5_000_000,
    hasFixedPlans: false,
  },
  {
    code: 'GLO_AIRTIME',
    name: 'Globacom (Glo) Airtime',
    category: BillCategory.AIRTIME,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08051234567',
    feeKobo: 0,
    minAmountKobo: 10_000,
    maxAmountKobo: 5_000_000,
    hasFixedPlans: false,
  },
  {
    code: '9MOBILE_AIRTIME',
    name: '9mobile Airtime',
    category: BillCategory.AIRTIME,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08091234567',
    feeKobo: 0,
    minAmountKobo: 10_000,
    maxAmountKobo: 5_000_000,
    hasFixedPlans: false,
  },

  // MOBILE DATA (₦0 fee, fixed bundles)
  {
    code: 'MTN_DATA',
    name: 'MTN Data Bundles',
    category: BillCategory.DATA,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08031234567',
    feeKobo: 0,
    minAmountKobo: 120_000,
    maxAmountKobo: 1_500_000,
    hasFixedPlans: true,
    plans: [
      { code: 'MTN_1_5GB_30D', name: '1.5GB Monthly', description: '1.5GB valid for 30 days', amountKobo: 120_000 },
      { code: 'MTN_4_5GB_30D', name: '4.5GB Monthly', description: '4.5GB valid for 30 days', amountKobo: 250_000 },
      { code: 'MTN_10GB_30D', name: '10GB Monthly', description: '10GB valid for 30 days', amountKobo: 450_000 },
      { code: 'MTN_25GB_30D', name: '25GB Monthly', description: '25GB valid for 30 days', amountKobo: 900_000 },
    ],
  },
  {
    code: 'AIRTEL_DATA',
    name: 'Airtel Data Bundles',
    category: BillCategory.DATA,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08021234567',
    feeKobo: 0,
    minAmountKobo: 120_000,
    maxAmountKobo: 1_500_000,
    hasFixedPlans: true,
    plans: [
      { code: 'AIRTEL_2GB_30D', name: '2GB Monthly', description: '2GB valid for 30 days', amountKobo: 150_000 },
      { code: 'AIRTEL_6GB_30D', name: '6GB Monthly', description: '6GB valid for 30 days', amountKobo: 300_000 },
      { code: 'AIRTEL_12GB_30D', name: '12GB Monthly', description: '12GB valid for 30 days', amountKobo: 500_000 },
      { code: 'AIRTEL_30GB_30D', name: '30GB Monthly', description: '30GB valid for 30 days', amountKobo: 1_000_000 },
    ],
  },
  {
    code: 'GLO_DATA',
    name: 'Glo Data Bundles',
    category: BillCategory.DATA,
    identifierLabel: 'Phone Number',
    identifierPlaceholder: '08051234567',
    feeKobo: 0,
    minAmountKobo: 100_000,
    maxAmountKobo: 1_500_000,
    hasFixedPlans: true,
    plans: [
      { code: 'GLO_2_9GB_30D', name: '2.9GB Monthly', description: '2.9GB valid for 30 days', amountKobo: 100_000 },
      { code: 'GLO_7_7GB_30D', name: '7.7GB Monthly', description: '7.7GB valid for 30 days', amountKobo: 250_000 },
      { code: 'GLO_14GB_30D', name: '14GB Monthly', description: '14GB valid for 30 days', amountKobo: 400_000 },
    ],
  },

  // ELECTRICITY DISCOs (₦100 convenience fee)
  {
    code: 'EKEDC_PREPAID',
    name: 'Eko Electricity (EKEDC Prepaid)',
    category: BillCategory.ELECTRICITY,
    identifierLabel: 'Prepaid Meter Number',
    identifierPlaceholder: '45012345678',
    feeKobo: 10_000, // ₦100
    minAmountKobo: 100_000, // ₦1,000
    maxAmountKobo: 25_000_000, // ₦250,000
    hasFixedPlans: false,
  },
  {
    code: 'IKEDC_PREPAID',
    name: 'Ikeja Electric (IKEDC Prepaid)',
    category: BillCategory.ELECTRICITY,
    identifierLabel: 'Prepaid Meter Number',
    identifierPlaceholder: '04123456789',
    feeKobo: 10_000,
    minAmountKobo: 100_000,
    maxAmountKobo: 25_000_000,
    hasFixedPlans: false,
  },
  {
    code: 'AEDC_PREPAID',
    name: 'Abuja Electricity (AEDC Prepaid)',
    category: BillCategory.ELECTRICITY,
    identifierLabel: 'Prepaid Meter Number',
    identifierPlaceholder: '14123456789',
    feeKobo: 10_000,
    minAmountKobo: 100_000,
    maxAmountKobo: 25_000_000,
    hasFixedPlans: false,
  },
  {
    code: 'IBEDC_PREPAID',
    name: 'Ibadan Electricity (IBEDC Prepaid)',
    category: BillCategory.ELECTRICITY,
    identifierLabel: 'Prepaid Meter Number',
    identifierPlaceholder: '37123456789',
    feeKobo: 10_000,
    minAmountKobo: 100_000,
    maxAmountKobo: 25_000_000,
    hasFixedPlans: false,
  },

  // CABLE TV (₦100 convenience fee, fixed bouquets)
  {
    code: 'DSTV',
    name: 'DStv Nigeria',
    category: BillCategory.CABLE_TV,
    identifierLabel: 'Smartcard / IUC Number',
    identifierPlaceholder: '7012345678',
    feeKobo: 10_000,
    minAmountKobo: 790_000,
    maxAmountKobo: 3_700_000,
    hasFixedPlans: true,
    plans: [
      { code: 'DSTV_YANGA', name: 'DStv Yanga', description: 'Monthly bouquet renewal', amountKobo: 510_000 },
      { code: 'DSTV_CONFAM', name: 'DStv Confam', description: 'Monthly bouquet renewal', amountKobo: 930_000 },
      { code: 'DSTV_COMPACT', name: 'DStv Compact', description: 'Monthly bouquet renewal', amountKobo: 1_570_000 },
      { code: 'DSTV_COMPACT_PLUS', name: 'DStv Compact Plus', description: 'Monthly bouquet renewal', amountKobo: 2_500_000 },
    ],
  },
  {
    code: 'GOTV',
    name: 'GOtv Nigeria',
    category: BillCategory.CABLE_TV,
    identifierLabel: 'IUC Number',
    identifierPlaceholder: '2012345678',
    feeKobo: 10_000,
    minAmountKobo: 330_000,
    maxAmountKobo: 1_570_000,
    hasFixedPlans: true,
    plans: [
      { code: 'GOTV_JINJA', name: 'GOtv Jinja', description: 'Monthly bouquet renewal', amountKobo: 330_000 },
      { code: 'GOTV_JOLLI', name: 'GOtv Jolli', description: 'Monthly bouquet renewal', amountKobo: 485_000 },
      { code: 'GOTV_MAX', name: 'GOtv Max', description: 'Monthly bouquet renewal', amountKobo: 720_000 },
      { code: 'GOTV_SUPA', name: 'GOtv Supa', description: 'Monthly bouquet renewal', amountKobo: 960_000 },
    ],
  },
  {
    code: 'STARTIMES',
    name: 'StarTimes Nigeria',
    category: BillCategory.CABLE_TV,
    identifierLabel: 'Smartcard Number',
    identifierPlaceholder: '0212345678',
    feeKobo: 10_000,
    minAmountKobo: 260_000,
    maxAmountKobo: 650_000,
    hasFixedPlans: true,
    plans: [
      { code: 'STARTIMES_BASIC', name: 'StarTimes Basic', description: 'Monthly bouquet renewal', amountKobo: 330_000 },
      { code: 'STARTIMES_CLASSIC', name: 'StarTimes Classic', description: 'Monthly bouquet renewal', amountKobo: 450_000 },
      { code: 'STARTIMES_SUPER', name: 'StarTimes Super', description: 'Monthly bouquet renewal', amountKobo: 650_000 },
    ],
  },
];

export const BILLER_MAP: Record<string, BillerDefinition> = Object.fromEntries(
  BILLER_CATALOG.map((b) => [b.code, b])
);

export interface BillPaymentEntity {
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

export interface SavedBillerEntity {
  id: string;
  userId: string;
  category: BillCategory;
  billerCode: string;
  billerName: string;
  customerIdentifier: string;
  nickname: string;
  createdAt: string;
}

export interface CustomerBillsOverviewResponse {
  hasActiveWallet: boolean;
  walletBalanceKobo: number;
  dailyOutgoingRemainingKobo: number;
  catalog: BillerDefinition[];
  savedBillers: SavedBillerEntity[];
  recentBills: BillPaymentEntity[];
}

export interface AdminBillsSummary {
  totalCompletedCount: number;
  totalRefundedCount: number;
  totalBillVolumeKobo: number;
  totalFeesEarnedKobo: number;
  billSettlementGlKobo: number;
  isReconciled: boolean;
  bills: BillPaymentEntity[];
}
