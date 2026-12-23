/**
 * Beyond Financials - Official Monthly Wallet & Loan Account Statement Service
 *
 * Security & Financial Integrity Controls:
 * - Strictly scoped per authenticated customer (`userId`) with ownership checks (anti-IDOR)
 * - Exact integer kobo arithmetic: Opening + Credits - Debits === Closing
 * - SHA-256 verification checksum over canonical statement figures
 * - RFC-4180 CSV export with formula-injection neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`)
 */

import crypto from 'crypto';
import {
  LoanStatementDocument,
  MonthlyWalletStatement,
  WalletStatementLine,
} from '../types/notificationsStatements';
import { EntryDirection } from '../types/ledger';
import { ledgerStore } from './ledgerStore';
import { loanStore } from './loanStore';
import { kycStore } from './kycStore';
import { userStore } from './userStore';

export class StatementDomainError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string
  ) {
    super(message);
    this.name = 'StatementDomainError';
  }
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel DDE) and applies RFC-4180 quoting.
 */
export function sanitizeCsvCell(raw: unknown): string {
  const str = raw === null || raw === undefined ? '' : String(raw);
  const cleaned = str.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  const safe = /^[=+\-@\t]|^\s+[=+\-@]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function csvRow(cells: unknown[]): string {
  return cells.map(sanitizeCsvCell).join(',');
}

function koboToDecimalString(kobo: number): string {
  const sign = kobo < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(kobo));
  const naira = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, '0');
  return `${sign}${naira}.${rem}`;
}

export function resolveStatementMonth(rawMonth?: string): {
  month: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
} {
  let month = (rawMonth || '').trim();
  if (!month) {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, '0');
    month = `${y}-${m}`;
  }

  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw new StatementDomainError(
      'Statement month must use YYYY-MM format (e.g. 2026-12).',
      400,
      'INVALID_STATEMENT_MONTH'
    );
  }

  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  if (year < 2020 || year > 2100) {
    throw new StatementDomainError(
      'Statement year is outside the supported range.',
      400,
      'INVALID_STATEMENT_MONTH'
    );
  }

  const startDate = new Date(Date.UTC(year, monthIdx, 1, 0, 0, 0, 0));
  const endDate = new Date(Date.UTC(year, monthIdx + 1, 1, 0, 0, 0, 0));
  const periodLabel = startDate.toLocaleDateString('en-NG', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return {
    month,
    periodStart: startDate.toISOString(),
    periodEnd: endDate.toISOString(),
    periodLabel,
  };
}

class StatementService {
  public async generateMonthlyWalletStatement(
    userId: string,
    rawMonth?: string
  ): Promise<MonthlyWalletStatement> {
    const { month, periodStart, periodEnd, periodLabel } = resolveStatementMonth(rawMonth);

    const [user, wallet, kyc, periodData] = await Promise.all([
      userStore.findById(userId),
      ledgerStore.findCustomerWallet(userId),
      kycStore.getOrCreateProfile(userId),
      ledgerStore.listCustomerPeriodStatement(userId, periodStart, periodEnd),
    ]);

    if (!user) {
      throw new StatementDomainError('Customer account not found.', 404, 'USER_NOT_FOUND');
    }
    if (!wallet || !periodData) {
      throw new StatementDomainError(
        'Activate your NGN wallet before generating a monthly wallet statement.',
        404,
        'WALLET_NOT_FOUND'
      );
    }

    let totalCreditsKobo = 0;
    let totalDebitsKobo = 0;
    let totalFeesKobo = 0;

    const entries: WalletStatementLine[] = periodData.entries.map((entry) => {
      const isCredit = entry.direction === EntryDirection.CREDIT;
      const creditKobo = isCredit ? entry.amountKobo : 0;
      const debitKobo = isCredit ? 0 : entry.amountKobo;
      totalCreditsKobo += creditKobo;
      totalDebitsKobo += debitKobo;
      totalFeesKobo += entry.feeKobo;

      return {
        entryId: entry.entryId,
        transactionId: entry.transactionId,
        postedAt: entry.postedAt,
        reference: entry.reference,
        transactionType: entry.transactionType,
        status: entry.status,
        direction: entry.direction,
        debitKobo,
        creditKobo,
        feeKobo: entry.feeKobo,
        balanceAfterKobo: entry.balanceAfterKobo,
        narration: entry.narration,
        counterpartyLabel: entry.counterpartyLabel,
      };
    });

    const openingBalanceKobo = periodData.openingBalanceKobo;
    const expectedClosingKobo = openingBalanceKobo + totalCreditsKobo - totalDebitsKobo;
    const closingBalanceKobo =
      entries.length > 0 ? entries[entries.length - 1].balanceAfterKobo : openingBalanceKobo;
    const isReconciled = expectedClosingKobo === closingBalanceKobo;

    const canonicalPayload = JSON.stringify({
      userId: user.id,
      accountNumber: wallet.accountNumber,
      month,
      openingBalanceKobo,
      totalCreditsKobo,
      totalDebitsKobo,
      closingBalanceKobo,
      entryIds: entries.map((e) => `${e.entryId}:${e.balanceAfterKobo}`),
    });

    const verificationHash = crypto
      .createHash('sha256')
      .update(canonicalPayload)
      .digest('hex')
      .toUpperCase();

    return {
      statementId: `BF-STM-${month.replace('-', '')}-${wallet.accountNumber.slice(-4)}`,
      month,
      periodLabel,
      periodStart,
      periodEnd,
      generatedAt: new Date().toISOString(),
      currency: 'NGN',
      accountHolderName: `${user.firstName} ${user.lastName}`,
      accountHolderEmail: user.email,
      accountNumber: wallet.accountNumber,
      accountStatus: wallet.status,
      kycTier: kyc.currentTier,
      openingBalanceKobo,
      totalCreditsKobo,
      totalDebitsKobo,
      totalFeesKobo,
      netChangeKobo: totalCreditsKobo - totalDebitsKobo,
      closingBalanceKobo,
      entryCount: entries.length,
      isReconciled,
      verificationHash,
      entries,
    };
  }

  public formatWalletStatementCsv(statement: MonthlyWalletStatement): string {
    const lines: string[] = [
      csvRow(['Beyond Financials - Official Monthly NGN Wallet Statement']),
      csvRow(['Statement ID', statement.statementId]),
      csvRow(['Account Holder', statement.accountHolderName]),
      csvRow(['Account Number', statement.accountNumber]),
      csvRow(['KYC Tier', statement.kycTier]),
      csvRow(['Statement Period', `${statement.periodLabel} (${statement.month})`]),
      csvRow(['Generated At (UTC)', statement.generatedAt]),
      csvRow(['Opening Balance (NGN)', koboToDecimalString(statement.openingBalanceKobo)]),
      csvRow(['Total Credits (NGN)', koboToDecimalString(statement.totalCreditsKobo)]),
      csvRow(['Total Debits (NGN)', koboToDecimalString(statement.totalDebitsKobo)]),
      csvRow(['Closing Balance (NGN)', koboToDecimalString(statement.closingBalanceKobo)]),
      csvRow(['Ledger Reconciliation', statement.isReconciled ? 'RECONCILED' : 'CHECK_REQUIRED']),
      csvRow(['Verification SHA-256', statement.verificationHash]),
      '',
      csvRow([
        'Posted Date (UTC)',
        'Reference',
        'Transaction Type',
        'Description',
        'Counterparty',
        'Debit (NGN)',
        'Credit (NGN)',
        'Fee (NGN)',
        'Running Balance (NGN)',
        'Status',
      ]),
    ];

    for (const entry of statement.entries) {
      lines.push(
        csvRow([
          entry.postedAt,
          entry.reference,
          entry.transactionType,
          entry.narration,
          entry.counterpartyLabel || '',
          entry.debitKobo > 0 ? koboToDecimalString(entry.debitKobo) : '',
          entry.creditKobo > 0 ? koboToDecimalString(entry.creditKobo) : '',
          entry.feeKobo > 0 ? koboToDecimalString(entry.feeKobo) : '0.00',
          koboToDecimalString(entry.balanceAfterKobo),
          entry.status,
        ])
      );
    }

    return `${lines.join('\r\n')}\r\n`;
  }

  public async generateLoanStatement(
    userId: string,
    loanId: string
  ): Promise<LoanStatementDocument> {
    const [user, loan] = await Promise.all([
      userStore.findById(userId),
      loanStore.findLoanById(loanId, true),
    ]);

    if (!user) {
      throw new StatementDomainError('Customer account not found.', 404, 'USER_NOT_FOUND');
    }
    if (!loan || loan.userId !== userId) {
      throw new StatementDomainError('Loan facility not found.', 404, 'LOAN_NOT_FOUND');
    }

    const totalPaidKobo = loan.principalPaidKobo + loan.interestPaidKobo;
    const totalRemainingKobo = loan.principalOutstandingKobo + loan.interestOutstandingKobo;

    const canonicalPayload = JSON.stringify({
      userId: user.id,
      loanId: loan.id,
      reference: loan.reference,
      status: loan.status,
      principalKobo: loan.principalKobo,
      totalPaidKobo,
      totalRemainingKobo,
      repaymentIds: (loan.repayments || []).map((r) => `${r.id}:${r.amountKobo}`),
    });

    const verificationHash = crypto
      .createHash('sha256')
      .update(canonicalPayload)
      .digest('hex')
      .toUpperCase();

    return {
      statementId: `BF-LNSTM-${loan.reference.slice(-6)}`,
      generatedAt: new Date().toISOString(),
      currency: 'NGN',
      borrowerName: `${user.firstName} ${user.lastName}`,
      borrowerEmail: user.email,
      loan,
      totalPaidKobo,
      totalRemainingKobo,
      verificationHash,
    };
  }

  public formatLoanStatementCsv(doc: LoanStatementDocument): string {
    const { loan } = doc;
    const lines: string[] = [
      csvRow(['Beyond Financials - Official Credit Facility Statement']),
      csvRow(['Statement ID', doc.statementId]),
      csvRow(['Borrower', doc.borrowerName]),
      csvRow(['Loan Reference', loan.reference]),
      csvRow(['Product', loan.productName]),
      csvRow(['Status', loan.status]),
      csvRow(['Generated At (UTC)', doc.generatedAt]),
      csvRow(['Principal Approved (NGN)', koboToDecimalString(loan.principalKobo)]),
      csvRow(['Origination Fee (NGN)', koboToDecimalString(loan.originationFeeKobo)]),
      csvRow(['Net Disbursed (NGN)', koboToDecimalString(loan.netDisbursedKobo)]),
      csvRow(['Total Repayable (NGN)', koboToDecimalString(loan.totalRepayableKobo)]),
      csvRow(['Total Paid To Date (NGN)', koboToDecimalString(doc.totalPaidKobo)]),
      csvRow(['Remaining Balance (NGN)', koboToDecimalString(doc.totalRemainingKobo)]),
      csvRow(['Verification SHA-256', doc.verificationHash]),
      '',
      csvRow(['REPAYMENT HISTORY']),
      csvRow([
        'Date (UTC)',
        'Repayment ID',
        'Ledger Transaction ID',
        'Total Paid (NGN)',
        'Principal Paid (NGN)',
        'Interest Paid (NGN)',
      ]),
    ];

    for (const rep of loan.repayments || []) {
      lines.push(
        csvRow([
          rep.createdAt,
          rep.id,
          rep.ledgerTransactionId,
          koboToDecimalString(rep.amountKobo),
          koboToDecimalString(rep.principalPaidKobo),
          koboToDecimalString(rep.interestPaidKobo),
        ])
      );
    }

    lines.push('');
    lines.push(csvRow(['AMORTIZATION SCHEDULE']));
    lines.push(
      csvRow([
        'Installment #',
        'Due Date (UTC)',
        'Principal Due (NGN)',
        'Interest Due (NGN)',
        'Total Due (NGN)',
        'Principal Paid (NGN)',
        'Interest Paid (NGN)',
        'Status',
      ])
    );

    for (const inst of loan.installments || []) {
      lines.push(
        csvRow([
          inst.installmentNumber,
          inst.dueDate,
          koboToDecimalString(inst.principalDueKobo),
          koboToDecimalString(inst.interestDueKobo),
          koboToDecimalString(inst.totalDueKobo),
          koboToDecimalString(inst.principalPaidKobo),
          koboToDecimalString(inst.interestPaidKobo),
          inst.status,
        ])
      );
    }

    return `${lines.join('\r\n')}\r\n`;
  }
}

export const statementService = new StatementService();
