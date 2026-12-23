/**
 * Beyond Financials - Public Services & Product Data Catalog
 *
 * Strict Operational Honesty Guidelines:
 * - Clearly distinguishes core customer web portal features from manual review workflows
 *   and upcoming external partner/regulatory capabilities.
 * - Zero invented interest rates, guaranteed returns, approval guarantees, or fake banking claims.
 * - Zero waitlist-focused pre-launch copy.
 */

import { ServiceDefinition, ServiceStatusConfig, ServiceStatusType } from '../types/services';

export const SERVICE_STATUS_MAP: Record<ServiceStatusType, ServiceStatusConfig> = {
  AVAILABLE: {
    type: 'AVAILABLE',
    label: 'Web Portal',
    badgeVariant: 'emerald',
    description: 'Available inside the Beyond Financials customer web portal.',
    isPhase1: true,
  },
  COMING_SOON: {
    type: 'COMING_SOON',
    label: 'Expanding Scope',
    badgeVariant: 'amber',
    description: 'Core workspace available; external partner connectivity in preparation.',
    isPhase1: true,
  },
  JOIN_WAITLIST: {
    type: 'JOIN_WAITLIST',
    label: 'Manual Review',
    badgeVariant: 'blue',
    description: 'Available via guided application and manual compliance or Treasury review.',
    isPhase1: true,
  },
  FUTURE: {
    type: 'FUTURE',
    label: 'Coming Soon',
    badgeVariant: 'slate',
    description: 'Foundation tools available; external market/trading execution is planned.',
    isPhase1: false,
  },
};

export const SERVICES_LIST: ServiceDefinition[] = [
  {
    id: 'banking',
    slug: 'banking',
    title: 'Digital Wallet, Transfers & Payouts',
    tagline: 'Structured NGN wallet accounting, internal transfers, and payout tracking',
    shortDescription:
      'Hold and track your NGN balance on a double-entry ledger, send ₦0-fee internal wallet transfers, and submit bank payout requests with full settlement visibility.',
    fullDescription:
      'The Beyond Financials Digital Wallet is the foundation of your customer web portal. Track available balances and holds in real time, transfer NGN internally between verified Beyond Financials accounts at ₦0.00 fee, manage saved beneficiaries, export printable statements, and submit external bank payout requests reviewed by our Treasury desk.',
    category: 'Core Banking',
    status: 'AVAILABLE',
    waitlistInterest: 'digital_banking',
    waitlistButtonText: 'Open Customer Account',
    metaTitle: 'Digital Wallet, Transfers & Bank Payouts | Beyond Financials',
    metaDescription:
      'Manage your NGN digital wallet, send ₦0-fee internal transfers, export printable statements, and track bank payout requests on Beyond Financials.',
    canonicalPath: '/services/banking',
    phase: 'near_term',
    features: [
      {
        title: 'Double-Entry NGN Ledger',
        description:
          'Every deposit, internal transfer, vault contribution, and payout hold is recorded as a balanced double-entry accounting record with unique reference IDs.',
        tag: 'Web Portal',
      },
      {
        title: 'Internal Wallet P2P Transfers',
        description:
          'Verify recipient wallet details before confirming and move NGN between verified Beyond Financials accounts with ₦0.00 internal transfer fees.',
        tag: 'Web Portal',
      },
      {
        title: 'Saved Beneficiary Directory',
        description:
          'Store frequent internal and external transfer recipients in a searchable directory with quick prefill and safe confirmation controls.',
        tag: 'Web Portal',
      },
      {
        title: 'External Bank Payout Requests',
        description:
          'Submit guided bank payout requests from your wallet balance with transparent ledger holds, manual Treasury settlement review, and full status tracking.',
        tag: 'Manual Treasury Review',
      },
      {
        title: 'KYC Tiered Transaction Limits',
        description:
          'Single-transfer and daily outgoing caps scale transparently according to your manually verified KYC tier (Tier 1 through Tier 3).',
        tag: 'Web Portal',
      },
      {
        title: 'Printable Statements & Receipts',
        description:
          'Filter transaction history by direction or type and print official transaction receipts and monthly account statements directly from the portal.',
        tag: 'Web Portal',
      },
    ],
    benefits: [
      {
        audience: 'Everyday Individuals & Families',
        headline: 'Clear Visibility Into Every Naira',
        description:
          'Keep daily wallet funds separate from goal vaults and track every credit, debit, and pending hold without guesswork.',
        keyPoints: [
          'Searchable ledger history with verifiable reference numbers',
          'Instant balance privacy toggle on your dashboard',
          'Printable single-transaction receipts and monthly statements',
        ],
      },
      {
        audience: 'Salary Earners & Professionals',
        headline: 'Organized Cash Flow Across Workspaces',
        description:
          'Connect your primary NGN wallet directly to goal savings vaults, structured loan repayments, and utility bill records.',
        keyPoints: [
          '₦0.00 internal fee when moving funds into savings vaults',
          'Direct NGN wallet repayment channel for active credit facilities',
          'Clear daily limit remaining indicators on every transfer screen',
        ],
      },
      {
        audience: 'Small Business Owners & Operators',
        headline: 'Audit-Ready Transaction Records',
        description:
          'Maintain clean records of internal transfers, beneficiary payouts, and monthly statements suitable for internal bookkeeping.',
        keyPoints: [
          'Immutable double-entry ledger history',
          'Clear separation between pending payout holds and settled transfers',
          'Protected account access with optional WebAuthn passkeys on supported devices',
        ],
      },
    ],
    workflow: [
      {
        step: '01',
        title: 'Create & Verify Account',
        description:
          'Register on the web portal, confirm your email address, and secure your profile with password and optional WebAuthn passkey sign-in on supported devices.',
      },
      {
        step: '02',
        title: 'Complete Tiered KYC Review',
        description:
          'Submit identity verification details inside your authenticated portal for manual compliance review and tier assignment.',
      },
      {
        step: '03',
        title: 'Activate Your NGN Wallet',
        description:
          'Access your NGN ledger wallet, review your tier limits, and save trusted internal or external beneficiaries.',
      },
      {
        step: '04',
        title: 'Transfer, Save & Track Payouts',
        description:
          'Move funds internally at ₦0.00 fee, allocate to savings vaults, or submit external bank payout requests for Treasury settlement review.',
      },
    ],
    faqs: [
      {
        question: 'Is Beyond Financials a licensed commercial bank?',
        answer:
          'No. Beyond Financials is a financial technology platform and does not claim a commercial banking licence or NDIC deposit insurance. Internal wallet balances run on our double-entry ledger while external banking connectivity is subject to verified partner arrangements and regulatory approvals.',
      },
      {
        question: 'Are external bank payouts instant?',
        answer:
          'No. External bank payout requests submitted in the customer portal place an auditable ledger hold and undergo manual Treasury settlement review. Rejected payouts are automatically refunded back to your available wallet balance.',
      },
      {
        question: 'Are there fees for internal wallet-to-wallet transfers?',
        answer:
          'Internal wallet-to-wallet NGN transfers and savings vault contributions within Beyond Financials currently carry a ₦0.00 internal transfer fee. External payout tariffs are displayed transparently inside the Payouts workspace before confirmation.',
      },
      {
        question: 'Can I download or print official statements?',
        answer:
          'Yes. Both the Wallet statement view and dedicated Monthly Statements workspace support formatted, print-ready statements and individual transaction receipts.',
      },
    ],
    relatedServiceSlugs: ['savings', 'payments', 'loans'],
    disclaimer:
      'Beyond Financials is a financial technology platform, not a licensed bank. Internal ledger functionality does not imply live external banking connectivity; external bank payouts require manual Treasury settlement review.',
  },
  {
    id: 'savings',
    slug: 'savings',
    title: 'Savings Vaults',
    tagline: 'Disciplined internal ledger goal vaults for planned reserves',
    shortDescription:
      'Create Flexible and Time-Locked NGN savings vaults to ring-fence money for rent, tuition, emergencies, or business milestones — tracked transparently on the internal double-entry ledger (0% interest advertised).',
    fullDescription:
      'Saving is easier when target funds sit apart from everyday spending money. Beyond Financials Savings Vaults let you open Flexible and Time-Locked goal vaults tracked on our internal double-entry ledger, monitor milestone progress visually, and move balances between your NGN wallet and vaults with zero misleading APY or return promises. Internal ledger balances are not independently safeguarded bank deposits.',
    category: 'Wealth & Savings',
    status: 'AVAILABLE',
    waitlistInterest: 'smart_savings',
    waitlistButtonText: 'Open Savings Account',
    metaTitle: 'Savings Vaults | Flexible & Locked Goal Vaults — Beyond Financials',
    metaDescription:
      'Build disciplined reserves with Beyond Financials Flexible and Time-Locked Savings Vaults. Clear internal ledger tracking and goal progress in one portal.',
    canonicalPath: '/services/savings',
    phase: 'near_term',
    features: [
      {
        title: 'Flexible Savings Vaults',
        description:
          'Maintain an accessible emergency reserve that stays visually separate from your spending wallet while allowing withdrawals back to your wallet whenever needed.',
        tag: 'Web Portal',
      },
      {
        title: 'Time-Locked Discipline Vaults',
        description:
          'Lock target funds until a chosen maturity date to curb impulsive spending, with clear upfront disclosure of early-break terms before creation.',
        tag: 'Web Portal',
      },
      {
        title: 'Double-Entry Ledger Tracking',
        description:
          'All vault contributions and withdrawals are recorded as balanced double-entry internal ledger entries with 0% advertised interest and zero fabricated yield claims.',
        tag: 'Web Portal',
      },
      {
        title: 'Visual Target Progress',
        description:
          'Assign target amounts and names (rent, tuition, equipment, emergencies) and monitor completion percentages across active vaults.',
        tag: 'Web Portal',
      },
      {
        title: '₦0.00 Internal Contributions',
        description:
          'Top up any active vault directly from your available NGN wallet balance with immediate ledger confirmation and receipt records.',
        tag: 'Web Portal',
      },
      {
        title: 'Clean Vault Lifecycle Controls',
        description:
          'Inspect individual vault ledgers, filter active vs. completed vaults, and cleanly close zero-balance vaults once your goal is fulfilled.',
        tag: 'Web Portal',
      },
    ],
    benefits: [
      {
        audience: 'Households & Goal Planners',
        headline: 'Protect Rent, Tuition & Emergency Buffers',
        description:
          'Keep essential upcoming expenses separate from daily spending cash so recurring obligations never catch you off guard.',
        keyPoints: [
          'Run multiple named goal vaults simultaneously',
          'See combined NGN wallet and vault balances in one summary',
          'Clear maturity dates on time-locked vaults',
        ],
      },
      {
        audience: 'Disciplined Savers',
        headline: 'Structure Without Misleading Return Claims',
        description:
          'Focus on consistent goal accumulation with complete clarity about how your vault balances are tracked and when they unlock.',
        keyPoints: [
          'Non-interest-bearing goal vaults (0% advertised interest — no unverified APY)',
          'Immediate internal ledger confirmation on every contribution',
          'Optional time locks to prevent unplanned withdrawals',
        ],
      },
      {
        audience: 'Small Business Owners',
        headline: 'Ring-Fence Inventory & Tax Reserves',
        description:
          'Set aside portions of business inflows for restocking, equipment upgrades, or annual operating renewals.',
        keyPoints: [
          'Separate operational float from targeted capital reserves',
          'Audit-ready contribution and withdrawal history',
          'Reviewed as part of your overall financial profile during credit underwriting',
        ],
      },
    ],
    workflow: [
      {
        step: '01',
        title: 'Open Your Customer Portal',
        description:
          'Sign in to Beyond Financials and navigate to the Savings Vaults workspace with an active NGN wallet.',
      },
      {
        step: '02',
        title: 'Choose Flexible or Time-Locked',
        description:
          'Name your goal, set an optional target amount, and choose either Flexible access or a Time-Locked maturity date.',
      },
      {
        step: '03',
        title: 'Contribute Principal at ₦0.00 Fee',
        description:
          'Move funds from your NGN wallet into your vault with balanced double-entry internal ledger confirmation.',
      },
      {
        step: '04',
        title: 'Track & Withdraw Upon Goal Maturity',
        description:
          'Monitor progress bars toward your target and withdraw funds back to your NGN wallet whenever eligible.',
      },
    ],
    faqs: [
      {
        question: 'Does Beyond Financials pay guaranteed interest on Savings Vaults?',
        answer:
          'No. Savings Vaults currently operate as non-interest-bearing internal ledger goal vaults (0% advertised interest). They are not an investment product, do not represent independently safeguarded bank deposits, and Beyond Financials never guarantees returns.',
      },
      {
        question: 'What is the difference between Flexible and Time-Locked vaults?',
        answer:
          'Flexible vaults allow withdrawals back to your NGN wallet at any time. Time-Locked vaults hold funds until your chosen maturity date to encourage discipline; early break rules are clearly disclosed before you confirm creation.',
      },
      {
        question: 'How many active savings vaults can I create?',
        answer:
          'You can maintain multiple simultaneous active goal vaults directly inside your Savings Vaults workspace, organized across Flexible and Time-Locked categories.',
      },
      {
        question: 'Are vault contributions recorded on my statements?',
        answer:
          'Yes. Every contribution, withdrawal, and vault closure is recorded on our double-entry ledger with downloadable reference receipts.',
      },
    ],
    relatedServiceSlugs: ['banking', 'investments', 'loans'],
    disclaimer:
      'Savings vaults operate as non-interest-bearing internal double-entry ledger goal vaults (0% advertised interest). Internal ledger balances do not represent independently safeguarded bank deposits or NDIC-insured accounts, and Beyond Financials does not guarantee returns.',
  },
  {
    id: 'loans',
    slug: 'loans',
    title: 'Credit & Loans',
    tagline: 'Upfront repayment quotes and respectful manual credit underwriting',
    shortDescription:
      'Review indicative server-calculated loan quotes, apply with clear 60% DTI safeguards, and undergo manual underwriting — with zero contact scraping.',
    fullDescription:
      'Credit should be transparent, structured, and dignified. Inside the Beyond Financials Loans workspace, eligible customers can explore fixed-rate credit products, preview indicative server-calculated repayment schedules before submitting, and route applications to our Credit Underwriting desk for careful manual review. Indicative quotes do not represent approved loans.',
    category: 'Credit & Financing',
    status: 'JOIN_WAITLIST',
    waitlistInterest: 'personal_loans',
    waitlistButtonText: 'Create Account to Explore',
    metaTitle: 'Credit & Loans | Transparent Underwriting — Beyond Financials',
    metaDescription:
      'Preview indicative loan repayment schedules, apply for structured financing with manual credit underwriting, and experience zero contact scraping on Beyond Financials.',
    canonicalPath: '/services/loans',
    phase: 'near_term',
    features: [
      {
        title: 'Indicative Server-Calculated Quotes',
        description:
          'Inspect indicative principal, fixed interest, total repayable amount, and installment schedule dates before deciding whether to submit an application for manual review.',
        tag: 'Web Portal',
      },
      {
        title: 'Manual Credit Underwriting Queue',
        description:
          'Every application is reviewed by authorized underwriting officers using verified KYC tier, stated income, 60% debt-to-income cap, and savings history.',
        tag: 'Manual Review',
      },
      {
        title: 'Salary, Personal & Business Profiles',
        description:
          'Structured financing options designed around real cash flows for salary earners, civil servants, small business owners, and households.',
        tag: 'Manual Review',
      },
      {
        title: 'Direct NGN Wallet Disbursement & Repayment',
        description:
          'Approved facilities credit directly into your Beyond Financials NGN wallet and support clear manual repayments with interest-first ledger receipts.',
        tag: 'Web Portal',
      },
      {
        title: 'Scenario Repayment Planner',
        description:
          'Use the built-in illustrative scenario calculator inside the portal to compare tenors and installment commitments responsibly.',
        tag: 'Web Portal',
      },
      {
        title: 'Zero Contact Scraping Guarantee',
        description:
          'We never request phonebook permissions or contact your family, friends, or employers regarding your credit application or repayment status.',
        tag: 'Core Policy',
      },
    ],
    benefits: [
      {
        audience: 'Salary Earners & Civil Servants',
        headline: 'Clarity Before You Commit',
        description:
          'Review every repayment figure and installment date upfront so monthly obligations fit comfortably within your real income.',
        keyPoints: [
          '60% debt-to-income affordability guardrail',
          'Clear fixed-rate repayment schedule preview before submission',
          'Full privacy and respectful direct communication',
        ],
      },
      {
        audience: 'Entrepreneurs & Small Businesses',
        headline: 'Structured Working Capital Planning',
        description:
          'Submit organized financing requests alongside your savings cushion and verified KYC tier for human underwriting review.',
        keyPoints: [
          'Human credit officer evaluation rather than opaque instant-loan bots',
          'Track application status from Pending Review through Active or Repaid',
          'Full repayment history and facility ledger receipts',
        ],
      },
      {
        audience: 'Households & Everyday Borrowers',
        headline: 'Dignified Credit Without Predatory Traps',
        description:
          'No hidden deductions, no contact-list shaming, and no unsolicited third-party harassment under any circumstance.',
        keyPoints: [
          'Strict anti-harassment and zero contact scraping commitment',
          'Manual wallet repayments with complete visibility of principal vs. interest',
          'No fabricated credit scores or deceptive instant-approval promises',
        ],
      },
    ],
    workflow: [
      {
        step: '01',
        title: 'Complete KYC & Activate Wallet',
        description:
          'Verify your identity tier and activate your NGN wallet inside the customer web portal to unlock eligible credit products.',
      },
      {
        step: '02',
        title: 'Generate an Indicative Quote',
        description:
          'Select a product, principal amount, and tenor to inspect an indicative server-calculated repayment breakdown before applying.',
      },
      {
        step: '03',
        title: 'Submit for Manual Underwriting',
        description:
          'Submit your application into the Credit Underwriting Queue. Approval is evaluated manually and is never guaranteed.',
      },
      {
        step: '04',
        title: 'Track Facility & Repay Transparently',
        description:
          'Monitor approved facilities, review installment progress, and submit manual repayments directly from your NGN wallet.',
      },
    ],
    faqs: [
      {
        question: 'Are loan approvals instant or guaranteed?',
        answer:
          'No. Every loan application submitted in the customer portal enters our manual Credit Underwriting Queue for review by authorized staff. Eligibility depends on KYC tier, affordability checks (60% DTI cap), and underwriting review.',
      },
      {
        question: 'Will Beyond Financials access my phone contacts or message people I know?',
        answer:
          'Never. Beyond Financials strictly prohibits phonebook harvesting and third-party harassment. All credit communication is strictly confidential and conducted directly with you.',
      },
      {
        question: 'Can I see the full repayment breakdown before applying?',
        answer:
          'Yes. The Loans workspace computes and displays the full principal, interest, total repayable amount, and schedule breakdown before you confirm submission.',
      },
      {
        question: 'How are active loans repaid?',
        answer:
          'Active facilities are repaid manually through your Beyond Financials NGN wallet with full double-entry receipts showing exact principal and interest allocation.',
      },
    ],
    relatedServiceSlugs: ['banking', 'savings'],
    disclaimer:
      'All loan applications are subject to identity verification, affordability checks, and manual credit underwriting review. Submitting an application does not guarantee approval.',
  },
  {
    id: 'payments',
    slug: 'payments',
    title: 'Utility Bills & Everyday Payments',
    tagline: 'Organized utility billing workspace with saved billers and ledger receipts',
    shortDescription:
      'Manage airtime, mobile data, electricity DISCOs, and cable TV billers with masked identifiers and downloadable double-entry receipts — as external vendor integrations roll out.',
    fullDescription:
      'The Utility Bills workspace brings airtime, mobile data, electricity distribution companies (DISCOs), and cable TV subscriptions into the same portal as your NGN wallet. Save frequent billers with masked identifiers, track fee transparency upfront, and keep organized digital receipts while live external utility vendor connectivity is being onboarded.',
    category: 'Everyday Payments',
    status: 'COMING_SOON',
    waitlistInterest: 'bill_payments',
    waitlistButtonText: 'Open Customer Account',
    metaTitle: 'Utility Bills & Everyday Payments | Beyond Financials',
    metaDescription:
      'Organize airtime, data, electricity DISCOs, and cable TV billers with saved templates and digital receipts inside Beyond Financials.',
    canonicalPath: '/services/payments',
    phase: 'near_term',
    features: [
      {
        title: 'Airtime & Mobile Data Workspace',
        description:
          'Structured workflows for major Nigerian mobile networks with saved phone numbers, ₦0 internal fee schedule, and transaction history.',
        tag: 'Web Portal',
      },
      {
        title: 'Electricity (DISCOs) & Cable TV',
        description:
          'Organized categories for prepaid/postpaid electricity meters and cable TV smartcards with transparent ₦100 fee disclosure.',
        tag: 'External Vendors Upcoming',
      },
      {
        title: 'Saved Biller Directory',
        description:
          'Store frequent meter numbers, smartcards, and phone numbers with custom nicknames and masked display identifiers for privacy.',
        tag: 'Web Portal',
      },
      {
        title: 'Double-Entry Ledger Receipts',
        description:
          'Every recorded bill payment posts cleanly to the internal ledger with a verifiable reference number and downloadable receipt modal.',
        tag: 'Web Portal',
      },
      {
        title: 'Tier-Enforced Outgoing Caps',
        description:
          'Utility spending respects your verified KYC daily outgoing transaction limits automatically.',
        tag: 'Web Portal',
      },
      {
        title: 'Transparent Fulfillment Status',
        description:
          'Clear operational disclosures distinguish internal ledger settlement from upcoming live third-party utility vendor fulfillment.',
        tag: 'Honest Scope',
      },
    ],
    benefits: [
      {
        audience: 'Households & Individuals',
        headline: 'Keep Recurring Bills Organized in One Place',
        description:
          'Store household meters, internet plans, and mobile numbers in one clean directory instead of re-entering numbers every month.',
        keyPoints: [
          'Masked meter and smartcard identifiers on receipts and history',
          'Filter payment history by category and status',
          'One-click prefill from saved billers',
        ],
      },
      {
        audience: 'Professionals & Remote Workers',
        headline: 'Verifiable Payment Records',
        description:
          'Maintain clean records and receipts for utility and connectivity expenses alongside your wallet statements.',
        keyPoints: [
          'Searchable history across Airtime, Data, Electricity, and Cable TV',
          'Clear fee visibility before every confirmation',
          'Linked directly to your primary NGN wallet',
        ],
      },
      {
        audience: 'Small Business Teams',
        headline: 'Centralized Expense Visibility',
        description:
          'Review utility outlays alongside internal transfers and payout requests from one consistent dashboard.',
        keyPoints: [
          'Double-entry accounting trail for every payment',
          'Clear separation of completed vs. refunded entries',
          'No hidden surcharges beyond disclosed tariffs',
        ],
      },
    ],
    workflow: [
      {
        step: '01',
        title: 'Select Utility Category',
        description:
          'Choose Airtime, Mobile Data, Electricity, or Cable TV inside the Utility Bills workspace.',
      },
      {
        step: '02',
        title: 'Enter or Pick Saved Biller',
        description:
          'Select a saved biller or enter your customer-provided phone, meter, or smartcard identifier.',
      },
      {
        step: '03',
        title: 'Review Fee & Confirm',
        description:
          'Inspect the exact debit total, disclosed tariff, and operational fulfillment notice before confirming.',
      },
      {
        step: '04',
        title: 'Archive Ledger Receipt',
        description:
          'View or print the recorded payment receipt anytime from your searchable bill history.',
      },
    ],
    faqs: [
      {
        question: 'Are live third-party utility vendor integrations currently connected?',
        answer:
          'The Utility Bills workspace operates on our internal double-entry settlement ledger with transparent disclosure that live external utility aggregator fulfillment is not yet operational. We never misrepresent simulated fulfillment as live external vendor dispatch.',
      },
      {
        question: 'Which bill categories are present in the portal workspace?',
        answer:
          'The portal includes structured categories for Airtime, Mobile Data, Electricity (DISCOs), and Cable TV, along with a saved billers directory and receipt viewer.',
      },
      {
        question: 'How are my meter and smartcard numbers protected?',
        answer:
          'Customer-provided identifiers are masked across saved biller lists, transaction history tables, and downloadable receipts.',
      },
      {
        question: 'Can I save frequent billers for faster entry?',
        answer:
          'Yes. You can save and manage nicknamed biller templates directly inside the Utility Bills workspace.',
      },
    ],
    relatedServiceSlugs: ['banking', 'savings'],
    disclaimer:
      'Utility bill payments currently settle on the internal double-entry ledger; live third-party utility vendor fulfillment integrations are not yet operational.',
  },
  {
    id: 'investments',
    slug: 'investments',
    title: 'Investments & Capital Markets',
    tagline: 'Structured fixed-income tracking today, regulated market access ahead',
    shortDescription:
      'Explore fixed-income instrument categories and review internal ledger tracking today, while regulated external brokerage and exchange connectivity is prepared.',
    fullDescription:
      'Long-term wealth building calls for structure and transparency. Beyond Financials provides a Capital Markets workspace for reviewing fixed-income categories (Money Market, Treasury Bills, Sovereign Bonds, Commercial Paper) and viewing internal ledger tracking records — while explicitly separating internal ledger records from unavailable regulated brokerage or exchange execution.',
    category: 'Capital & Markets',
    status: 'COMING_SOON',
    waitlistInterest: 'investments_future',
    waitlistButtonText: 'Create Account to Explore',
    metaTitle: 'Investments & Capital Markets | Beyond Financials',
    metaDescription:
      'Explore structured fixed-income tracking, suitability profiling, and transparent capital market disclosures on Beyond Financials.',
    canonicalPath: '/services/investments',
    phase: 'later',
    features: [
      {
        title: 'Fixed-Income Instrument Catalog',
        description:
          'Browse structured categories covering Money Market, Treasury Bills, Sovereign Bonds, and Commercial Paper with transparent risk ratings.',
        tag: 'Web Portal Foundation',
      },
      {
        title: 'Internal Ledger Position Tracking',
        description:
          'Track internal-ledger allocations, event timelines (subscriptions, distributions, redemptions), and asset class composition.',
        tag: 'Internal Ledger Only',
      },
      {
        title: 'Investor Suitability Profiling',
        description:
          'Complete a structured risk profile assessment to understand appropriate asset horizons before exploring future market offerings.',
        tag: 'Web Portal',
      },
      {
        title: 'Clear Risk & Non-Guarantee Disclosures',
        description:
          'Every instrument view explicitly notes that investments carry risk of loss and returns are never guaranteed.',
        tag: 'Core Policy',
      },
      {
        title: 'Consolidated Net Wealth View',
        description:
          'View NGN wallet cash, savings vaults, fixed-income records, and active credit liabilities together inside the Wealth workspace.',
        tag: 'Web Portal',
      },
      {
        title: 'Regulated Brokerage & Exchange Access',
        description:
          'External broker, exchange, SEC, and CSCS execution capabilities are planned and will open only with required regulatory approvals and licensed partners.',
        tag: 'Coming Soon',
      },
    ],
    benefits: [
      {
        audience: 'Long-Term Planners',
        headline: 'Structured Visibility Across Asset Classes',
        description:
          'Understand how liquid cash, internal savings vaults, and fixed-income ledger records fit together in one consolidated dashboard.',
        keyPoints: [
          'Clear breakdown across cash, vaults, and fixed-income records',
          'No fabricated daily mark-to-market tickers',
          'Honest distinction between internal ledger records and unavailable external brokerage custody',
        ],
      },
      {
        audience: 'First-Time Investors',
        headline: 'Risk-First Suitability Foundation',
        description:
          'Establish your risk tolerance and investment horizon calmly before committing capital to future regulated market products.',
        keyPoints: [
          'Guided suitability questionnaire stored on your profile',
          'Plain-language risk and liquidity explanations',
          'Zero hype or guaranteed-profit claims',
        ],
      },
      {
        audience: 'Compliance-Minded Savers',
        headline: 'Strict Regulatory Honesty',
        description:
          'We never represent internal ledger tracking as licensed stockbrokerage or direct exchange execution.',
        keyPoints: [
          'Explicit verification status labels on every capital markets screen',
          'Full audit timeline for recorded events',
          'External market execution strictly gated on verified approvals',
        ],
      },
    ],
    workflow: [
      {
        step: '01',
        title: 'Complete Suitability Assessment',
        description:
          'Answer risk tolerance, horizon, and objective questions inside the Wealth workspace.',
      },
      {
        step: '02',
        title: 'Review Instrument Disclosures',
        description:
          'Inspect asset categories, tenor ranges, credit ratings, and explicit notices distinguishing internal ledger records from unavailable external brokerage execution.',
      },
      {
        step: '03',
        title: 'Track Portfolio Composition',
        description:
          'View consolidated net wealth and recorded positions alongside your NGN wallet and savings vaults.',
      },
      {
        step: '04',
        title: 'Prepare for Regulated Expansion',
        description:
          'Access future regulated partner market offerings as required approvals and external integrations are formally launched.',
      },
    ],
    faqs: [
      {
        question: 'Does Beyond Financials currently provide live regulated brokerage or exchange trading?',
        answer:
          'No. External broker, exchange, SEC, and CSCS execution is not operational. The Capital Markets workspace provides internal ledger tracking and portfolio foundation tools with clear operational disclosures.',
      },
      {
        question: 'Are investment yields or returns guaranteed?',
        answer:
          'No. Investments can lose value and Beyond Financials never promises or guarantees returns. Any illustrative estimates are clearly labeled as non-guaranteed.',
      },
      {
        question: 'Why does the portal include a suitability assessment?',
        answer:
          'Suitability profiling helps establish your risk appetite, time horizon, and financial objectives responsibly before any future regulated wealth programs are enabled.',
      },
      {
        question: 'Where do I see my consolidated balances?',
        answer:
          'Inside the Wealth & Digital Assets workspace, you can review consolidated NGN wallet cash, savings vaults, fixed-income records, and active loan liabilities together.',
      },
    ],
    relatedServiceSlugs: ['crypto', 'savings', 'banking'],
    disclaimer:
      'Investments carry risk of loss and returns are never guaranteed. Beyond Financials does not currently provide regulated external brokerage, exchange, or CSCS execution.',
  },
  {
    id: 'crypto',
    slug: 'crypto',
    title: 'Wealth & Digital Assets',
    tagline: 'Suitability profiling and reference watchlist today, multi-asset tools ahead',
    shortDescription:
      'Assess your investor risk profile, organize a digital asset reference watchlist without speculative price feeds, and prepare for planned multi-asset capabilities.',
    fullDescription:
      'The Wealth & Digital Assets workspace brings together consolidated NGN net-worth tracking, investor suitability profiling, compliance-gated program pre-access, and a digital asset reference watchlist. Live cryptocurrency trading, live FX conversion, and external digital asset custody are planned for future release and are not currently operational.',
    category: 'Digital Assets',
    status: 'FUTURE',
    waitlistInterest: 'crypto_future',
    waitlistButtonText: 'Create Account to Explore',
    metaTitle: 'Wealth & Digital Assets | Beyond Financials',
    metaDescription:
      'Explore investor suitability profiling, consolidated NGN net wealth views, and our planned digital asset capabilities on Beyond Financials.',
    canonicalPath: '/services/crypto',
    phase: 'later',
    features: [
      {
        title: 'Consolidated Net Wealth Overview',
        description:
          'Review NGN wallet cash, savings vaults, fixed-income records, and active credit liabilities in a single net wealth summary.',
        tag: 'Web Portal',
      },
      {
        title: 'Investor Suitability & Risk Profile',
        description:
          'Record your risk profile and review compliance-gated eligibility for planned wealth programs.',
        tag: 'Web Portal',
      },
      {
        title: 'Digital Asset Reference Watchlist',
        description:
          'Bookmark digital assets of interest inside your workspace with explicit disclosure that no live pricing feed or trading is active.',
        tag: 'Reference Only',
      },
      {
        title: 'Server-Recorded Wealth Activity Log',
        description:
          'Maintain an auditable record of suitability updates, program enrollment requests, and watchlist changes.',
        tag: 'Web Portal',
      },
      {
        title: 'Planned Multi-Asset & FX Capabilities',
        description:
          'Future digital asset buying, selling, custody, and multi-currency conversion will only open when regulatory frameworks and licensed infrastructure permit.',
        tag: 'Coming Soon',
      },
      {
        title: 'Zero Speculative Tickers or Hype',
        description:
          'We do not display fabricated exchange prices, unverified APYs, or simulated live crypto execution on this platform.',
        tag: 'Core Policy',
      },
    ],
    benefits: [
      {
        audience: 'Forward-Looking Wealth Builders',
        headline: 'Unified Net-Worth Clarity',
        description:
          'See assets and liabilities side by side inside the same secure portal where you manage everyday funds.',
        keyPoints: [
          'Single consolidated view of NGN cash, vaults, and obligations',
          'Clear risk & integration status panel in the portal',
          'No fragmented third-party tracking spreadsheets required',
        ],
      },
      {
        audience: 'Digital Asset Explorers',
        headline: 'Responsible Preparation Without Speculation',
        description:
          'Keep a structured watchlist and complete suitability profiling without exposure to unverified or unregulated trading promises.',
        keyPoints: [
          'Transparent "No Live Price Feed" and "Not Operational" notices',
          'Zero private-key custody risk today',
          'Updates shared only when regulated infrastructure is formally ready',
        ],
      },
      {
        audience: 'Compliance-First Customers',
        headline: 'Strict Transparency on Scope',
        description:
          'Know exactly what is active inside the web portal today versus what remains planned for future regulatory release.',
        keyPoints: [
          'No unsupported crypto licensing claims',
          'Clear capital-loss risk warnings',
          'Protected by HttpOnly cookie sessions, CSRF protection, and optional passkeys on supported devices',
        ],
      },
    ],
    workflow: [
      {
        step: '01',
        title: 'Access the Wealth Workspace',
        description:
          'Sign in to your Beyond Financials customer portal and open Wealth & Digital Assets.',
      },
      {
        step: '02',
        title: 'Complete Risk & Suitability Profile',
        description:
          'Record your investment horizon, experience, and risk appetite for compliance-gated program eligibility.',
      },
      {
        step: '03',
        title: 'Organize Reference Watchlist',
        description:
          'Add or remove digital assets from your reference watchlist and review asset risk disclosures.',
      },
      {
        step: '04',
        title: 'Stay Ready for Future Expansion',
        description:
          'Live digital asset execution, custody, and FX conversion remain planned and will launch only under applicable regulatory approvals.',
      },
    ],
    faqs: [
      {
        question: 'Can I buy, sell, convert, or custody cryptocurrency on Beyond Financials today?',
        answer:
          'No. Live cryptocurrency trading, live FX conversion, and external digital asset custody are not operational. The portal currently provides suitability profiling, consolidated NGN net wealth views, and a reference-only watchlist.',
      },
      {
        question: 'Does Beyond Financials display live crypto prices?',
        answer:
          'No. The digital asset watchlist explicitly discloses that no live pricing feed is connected and no trading execution is active.',
      },
      {
        question: 'Are digital assets risky?',
        answer:
          'Yes. Digital assets can be highly volatile and can result in significant or total loss of capital. Beyond Financials never promises or guarantees returns.',
      },
      {
        question: 'When will live digital asset services open?',
        answer:
          'Live digital asset and cross-border FX capabilities are planned for future release and will only launch when required regulatory permissions and verified institutional infrastructure are in place.',
      },
    ],
    relatedServiceSlugs: ['investments', 'banking', 'savings'],
    disclaimer:
      'Live digital asset trading, custody, and FX conversion are not operational. Digital assets carry substantial risk of loss and Beyond Financials makes no return guarantees.',
  },
];

export const getServiceBySlug = (slug: string): ServiceDefinition | undefined => {
  return SERVICES_LIST.find((s) => s.slug === slug || s.id === slug);
};
