/**
 * Beyond Financials - Waitlist & Lead Acquisition Data Store Service
 *
 * CORE RESPONSIBILITIES:
 * - Persistent PostgreSQL storage when DATABASE_URL is configured (with ACID transactions)
 * - Hermetic in-memory fallback for automated tests / unconfigured local preview
 * - Structured lead lifecycle management (NEW -> CONTACTED -> QUALIFIED -> CONVERTED -> UNSUBSCRIBED)
 * - Safe deduplication via normalized email
 * - Explicit consent verification and timestamp auditing
 * - CSV export with formula injection prevention
 * - Keyed HMAC-SHA256 IP hashing and PII-minimized administrative audit trails
 */

import { PoolClient } from 'pg';
import {
  WaitlistLead,
  LeadStatus,
  InterestCategory,
  AcquisitionSource,
  LeadFilterParams,
  LeadAnalyticsSummary,
  AuditLogEntry,
} from '../types';
import { CryptoService } from './cryptoService';
import { isDatabaseConfigured, query, withTransaction } from '../db/pool';

export const INTEREST_MAP: Record<string, InterestCategory> = {
  banking: 'BANKING',
  digital_banking: 'BANKING',
  savings: 'SAVINGS',
  smart_savings: 'SAVINGS',
  disciplined_savings: 'SAVINGS',
  loans: 'LOANS',
  personal_loans: 'LOANS',
  business_financing: 'LOANS',
  sme: 'LOANS',
  payments: 'PAYMENTS',
  bill_payments: 'PAYMENTS',
  bills: 'PAYMENTS',
  investments: 'INVESTMENTS',
  investments_future: 'INVESTMENTS',
  crypto: 'CRYPTO',
  crypto_future: 'CRYPTO',
  merchants: 'MERCHANTS',
  merchant_services: 'MERCHANTS',
  agents: 'AGENTS',
  agency_banking: 'AGENTS',
  other: 'OTHER',
};

export const SOURCE_MAP: Record<string, AcquisitionSource> = {
  direct: 'DIRECT',
  homepage: 'HOMEPAGE',
  home: 'HOMEPAGE',
  services: 'SERVICES',
  banking: 'BANKING',
  savings: 'SAVINGS',
  loans: 'LOANS',
  payments: 'PAYMENTS',
  investments: 'INVESTMENTS',
  crypto: 'CRYPTO',
  contact: 'CONTACT',
  campaign: 'CAMPAIGN',
  referral: 'REFERRAL',
  web_portal_foundation: 'HOMEPAGE',
  web_portal_contact_form: 'CONTACT',
};

export const VALID_LEAD_STATUSES: LeadStatus[] = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'CONVERTED',
  'UNSUBSCRIBED',
];

export const VALID_INTEREST_CATEGORIES: InterestCategory[] = [
  'BANKING',
  'SAVINGS',
  'LOANS',
  'PAYMENTS',
  'INVESTMENTS',
  'CRYPTO',
  'MERCHANTS',
  'AGENTS',
  'OTHER',
];

// Static allowlist for ORDER BY clause — prevents SQL injection
const SORT_COLUMN_MAP: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  name: 'last_name, first_name',
  status: 'status',
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhoneNumber(phone?: string): string | undefined {
  if (!phone) return undefined;
  const digitsOnly = phone.replace(/[^\d+]/g, '');
  if (!digitsOnly) return undefined;

  if (digitsOnly.startsWith('0') && digitsOnly.length === 11) {
    return `+234${digitsOnly.slice(1)}`;
  }
  if (digitsOnly.startsWith('234') && digitsOnly.length === 13) {
    return `+${digitsOnly}`;
  }
  return digitsOnly;
}

export function normalizeInterest(interestStr: string): InterestCategory {
  const key = interestStr.toLowerCase().trim();
  return INTEREST_MAP[key] || 'OTHER';
}

export function normalizeSource(sourceStr?: string): AcquisitionSource {
  if (!sourceStr) return 'DIRECT';
  const key = sourceStr.toLowerCase().trim();
  return SOURCE_MAP[key] || sourceStr.toUpperCase().slice(0, 30);
}

export interface CreateLeadInput {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  primaryInterest: string;
  interests?: string[];
  customerSegment?: 'individual' | 'salary_earner' | 'business_owner' | 'student' | 'agent' | 'other';
  notes?: string;
  consent: boolean;
  source?: string;
  country?: string;
  referralCode?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  landingPage?: string;
  ip?: string;
}

interface LeadRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string | null;
  primary_interest: string;
  interests: string[];
  customer_segment: string;
  consent: boolean;
  consent_recorded_at: Date | string;
  source: string;
  status: string;
  status_notes: string | null;
  country: string | null;
  referral_code: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  landing_page: string | null;
  notes: string | null;
  ip_hash: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AuditRow {
  id: string;
  timestamp: Date | string;
  action: string;
  actor: string;
  target_id: string | null;
  ip_hash: string | null;
  details: Record<string, unknown> | null;
  level: string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function mapLeadRow(row: LeadRow): WaitlistLead {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phoneNumber: row.phone_number ?? undefined,
    primaryInterest: row.primary_interest as InterestCategory,
    interests: (row.interests || [row.primary_interest]) as InterestCategory[],
    customerSegment: row.customer_segment as WaitlistLead['customerSegment'],
    consent: Boolean(row.consent),
    consentRecordedAt: toIso(row.consent_recorded_at),
    source: row.source as AcquisitionSource,
    status: row.status as LeadStatus,
    statusNotes: row.status_notes ?? undefined,
    country: row.country ?? undefined,
    referralCode: row.referral_code ?? undefined,
    utmSource: row.utm_source ?? undefined,
    utmMedium: row.utm_medium ?? undefined,
    utmCampaign: row.utm_campaign ?? undefined,
    utmContent: row.utm_content ?? undefined,
    landingPage: row.landing_page ?? undefined,
    notes: row.notes ?? undefined,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ipHash: row.ip_hash ?? undefined,
  };
}

function mapAuditRow(row: AuditRow): AuditLogEntry {
  return {
    id: row.id,
    timestamp: toIso(row.timestamp),
    action: row.action,
    actor: row.actor,
    targetId: row.target_id ?? undefined,
    ipHash: row.ip_hash ?? undefined,
    details: row.details || undefined,
    level: (row.level as AuditLogEntry['level']) || 'INFO',
  };
}

class LeadStoreService {
  private leads: WaitlistLead[] = [];
  private auditLogs: AuditLogEntry[] = [];
  private unsubscribeTokens = new Map<string, string>();
  private seededMemory = false;

  private ensureMemorySeeded(): void {
    if (this.seededMemory) return;
    this.seededMemory = true;
    // Never seed sample leads in production or when connected to PostgreSQL.
    if (
      process.env.NODE_ENV === 'production' ||
      process.env.DISABLE_DEMO_SEED === 'true' ||
      isDatabaseConfigured()
    ) {
      return;
    }

    const seedData: Array<{
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      interest: InterestCategory;
      segment: WaitlistLead['customerSegment'];
      source: AcquisitionSource;
      status: LeadStatus;
      daysAgo: number;
      utmSource?: string;
      utmCampaign?: string;
      notes?: string;
    }> = [
      {
        firstName: 'Chidinma',
        lastName: 'Okonkwo',
        email: 'chidinma.okonkwo@example.com',
        phone: '+2348023456789',
        interest: 'SAVINGS',
        segment: 'salary_earner',
        source: 'HOMEPAGE',
        status: 'NEW',
        daysAgo: 1,
        utmSource: 'linkedin',
        utmCampaign: 'pre_launch_waitlist',
        notes: 'Interested in disciplined lock savings for rent.',
      },
      {
        firstName: 'Tunde',
        lastName: 'Adeleke',
        email: 'tunde.adeleke@example.com',
        phone: '+2348034567890',
        interest: 'BANKING',
        segment: 'business_owner',
        source: 'BANKING',
        status: 'QUALIFIED',
        daysAgo: 3,
        utmSource: 'google_search',
        utmCampaign: 'virtual_accounts_ng',
        notes: 'Runs a retail pharmacy chain in Ikeja, requires multiple sub-accounts.',
      },
      {
        firstName: 'Ibrahim',
        lastName: 'Musa',
        email: 'ibrahim.musa@example.com',
        phone: '+2348056789012',
        interest: 'LOANS',
        segment: 'business_owner',
        source: 'LOANS',
        status: 'CONTACTED',
        daysAgo: 5,
        utmSource: 'twitter_x',
        utmCampaign: 'sme_financing',
        notes: 'Needs inventory credit financing for seasonal supplies.',
      },
      {
        firstName: 'Ngozi',
        lastName: 'Eze',
        email: 'ngozi.eze@example.com',
        phone: '+2348078901234',
        interest: 'PAYMENTS',
        segment: 'individual',
        source: 'SERVICES',
        status: 'NEW',
        daysAgo: 2,
        utmSource: 'referral',
        utmCampaign: 'friend_share',
      },
      {
        firstName: 'Babatunde',
        lastName: 'Fashola',
        email: 'babatunde.f@example.com',
        phone: '+2348101234567',
        interest: 'INVESTMENTS',
        segment: 'salary_earner',
        source: 'INVESTMENTS',
        status: 'QUALIFIED',
        daysAgo: 6,
        utmSource: 'techcabal',
        utmCampaign: 'wealth_tech_review',
        notes: 'Inquired about capital market access and curated treasury bills.',
      },
      {
        firstName: 'Emeka',
        lastName: 'Nnamdi',
        email: 'emeka.nnamdi@example.com',
        phone: '+2348123456780',
        interest: 'CRYPTO',
        segment: 'student',
        source: 'CRYPTO',
        status: 'NEW',
        daysAgo: 4,
        utmSource: 'telegram',
        utmCampaign: 'web3_community',
      },
      {
        firstName: 'Amina',
        lastName: 'Bello',
        email: 'amina.bello@example.com',
        phone: '+2348145678901',
        interest: 'BANKING',
        segment: 'individual',
        source: 'HOMEPAGE',
        status: 'CONVERTED',
        daysAgo: 10,
        utmSource: 'direct',
        notes: 'Participated in pre-launch product discovery interview.',
      },
      {
        firstName: 'Kelechi',
        lastName: 'Nwosu',
        email: 'kelechi.nwosu@example.com',
        phone: '+2348167890123',
        interest: 'LOANS',
        segment: 'salary_earner',
        source: 'LOANS',
        status: 'NEW',
        daysAgo: 1,
        utmSource: 'facebook',
        utmCampaign: 'quick_credit',
      },
    ];

    const now = Date.now();
    for (const item of seedData) {
      const createdTime = new Date(now - item.daysAgo * 86400000).toISOString();
      const leadId = `LEAD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

      this.leads.push({
        id: leadId,
        firstName: item.firstName,
        lastName: item.lastName,
        email: normalizeEmail(item.email),
        phoneNumber: normalizePhoneNumber(item.phone),
        primaryInterest: item.interest,
        interests: [item.interest],
        customerSegment: item.segment,
        consent: true,
        consentRecordedAt: createdTime,
        source: item.source,
        status: item.status,
        statusNotes: item.notes,
        country: 'NG',
        utmSource: item.utmSource,
        utmCampaign: item.utmCampaign,
        landingPage: item.source === 'HOMEPAGE' ? '/' : `/services/${item.source.toLowerCase()}`,
        notes: item.notes,
        createdAt: createdTime,
        updatedAt: createdTime,
        ipHash: CryptoService.hashIp('127.0.0.1'),
      });
    }

    this.auditLogs.unshift({
      id: `AUD-${Date.now()}-BOOT`,
      timestamp: new Date().toISOString(),
      action: 'SYSTEM_INITIALIZED_SEEDED_PROSPECTS',
      actor: 'SYSTEM_BOOTSTRAP',
      details: { seededCount: this.leads.length },
      level: 'INFO',
    });
  }

  private async insertAuditWithClient(
    client: PoolClient,
    entry: Omit<AuditLogEntry, 'id' | 'timestamp'>
  ): Promise<void> {
    const id = CryptoService.generateId('aud', 10);
    const timestamp = new Date().toISOString();
    await client.query(
      `INSERT INTO audit_logs (id, timestamp, action, actor, target_id, ip_hash, details, level)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        id,
        timestamp,
        entry.action,
        entry.actor,
        entry.targetId || null,
        entry.ipHash || null,
        JSON.stringify(entry.details || {}),
        entry.level || 'INFO',
      ]
    );
  }

  public async createOrUpdateLead(
    input: CreateLeadInput
  ): Promise<{ lead: WaitlistLead; isDuplicate: boolean }> {
    const cleanEmail = normalizeEmail(input.email);
    const cleanPhone = normalizePhoneNumber(input.phoneNumber);
    const primaryInterest = normalizeInterest(input.primaryInterest);
    const source = normalizeSource(input.source);
    const now = new Date().toISOString();
    const ipHash = CryptoService.hashIp(input.ip);

    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const existingRes = await client.query<LeadRow>(
          'SELECT * FROM waitlist_leads WHERE email = $1 FOR UPDATE',
          [cleanEmail]
        );

        if (existingRes.rows[0]) {
          const existing = mapLeadRow(existingRes.rows[0]);
          const updatedInterests = Array.from(new Set([...existing.interests, primaryInterest]));
          const updatedNotes =
            input.notes && !existing.notes?.includes(input.notes)
              ? existing.notes
                ? `${existing.notes} | ${input.notes}`
                : input.notes
              : existing.notes;
          const updatedPhone = existing.phoneNumber || cleanPhone;
          const updatedUtmSource = existing.utmSource || input.utmSource;
          const updatedUtmMedium = existing.utmSource ? existing.utmMedium : input.utmMedium;
          const updatedUtmCampaign = existing.utmSource ? existing.utmCampaign : input.utmCampaign;
          const updatedUtmContent = existing.utmSource ? existing.utmContent : input.utmContent;

          const updatedRes = await client.query<LeadRow>(
            `UPDATE waitlist_leads
                SET interests = $2::text[],
                    notes = $3,
                    phone_number = $4,
                    utm_source = $5,
                    utm_medium = $6,
                    utm_campaign = $7,
                    utm_content = $8,
                    updated_at = $9
              WHERE id = $1
              RETURNING *`,
            [
              existing.id,
              updatedInterests,
              updatedNotes || null,
              updatedPhone || null,
              updatedUtmSource || null,
              updatedUtmMedium || null,
              updatedUtmCampaign || null,
              updatedUtmContent || null,
              now,
            ]
          );

          await this.insertAuditWithClient(client, {
            action: 'LEAD_DUPLICATE_SUBMISSION_CONSOLIDATED',
            actor: 'PUBLIC_PROSPECT',
            targetId: existing.id,
            ipHash,
            details: { primaryInterest, source },
            level: 'INFO',
          });

          return { lead: mapLeadRow(updatedRes.rows[0]), isDuplicate: true };
        }

        const leadId = `LEAD-${Date.now().toString(36).toUpperCase()}-${CryptoService.generateId('x', 3).slice(2).toUpperCase()}`;
        const insertRes = await client.query<LeadRow>(
          `INSERT INTO waitlist_leads (
             id, first_name, last_name, email, phone_number, primary_interest, interests,
             customer_segment, consent, consent_recorded_at, source, status, country,
             referral_code, utm_source, utm_medium, utm_campaign, utm_content, landing_page,
             notes, ip_hash, created_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7::text[],
             $8, $9, $10, $11, 'NEW', $12,
             $13, $14, $15, $16, $17, $18,
             $19, $20, $21, $21
           )
           RETURNING *`,
          [
            leadId,
            input.firstName.trim(),
            input.lastName.trim(),
            cleanEmail,
            cleanPhone || null,
            primaryInterest,
            [primaryInterest],
            input.customerSegment || 'individual',
            Boolean(input.consent),
            now,
            source,
            input.country || 'NG',
            input.referralCode || null,
            input.utmSource || null,
            input.utmMedium || null,
            input.utmCampaign || null,
            input.utmContent || null,
            input.landingPage || '/',
            input.notes?.trim() || null,
            ipHash || null,
            now,
          ]
        );

        const created = mapLeadRow(insertRes.rows[0]);
        await this.insertAuditWithClient(client, {
          action: 'LEAD_REGISTERED',
          actor: 'PUBLIC_PROSPECT',
          targetId: created.id,
          ipHash,
          details: {
            interest: created.primaryInterest,
            segment: created.customerSegment,
            source: created.source,
          },
          level: 'INFO',
        });

        return { lead: created, isDuplicate: false };
      });
    }

    // In-memory fallback
    this.ensureMemorySeeded();
    const existingIndex = this.leads.findIndex((lead) => lead.email === cleanEmail);

    if (existingIndex !== -1) {
      const existing = this.leads[existingIndex];
      const updatedInterests = Array.from(new Set([...existing.interests, primaryInterest]));

      existing.updatedAt = now;
      existing.interests = updatedInterests;
      if (input.notes && !existing.notes?.includes(input.notes)) {
        existing.notes = existing.notes ? `${existing.notes} | ${input.notes}` : input.notes;
      }
      if (cleanPhone && !existing.phoneNumber) {
        existing.phoneNumber = cleanPhone;
      }
      if (input.utmSource && !existing.utmSource) {
        existing.utmSource = input.utmSource;
        existing.utmMedium = input.utmMedium;
        existing.utmCampaign = input.utmCampaign;
        existing.utmContent = input.utmContent;
      }

      await this.recordAudit({
        action: 'LEAD_DUPLICATE_SUBMISSION_CONSOLIDATED',
        actor: 'PUBLIC_PROSPECT',
        targetId: existing.id,
        ipHash,
        details: { primaryInterest, source },
        level: 'INFO',
      });

      return { lead: existing, isDuplicate: true };
    }

    const leadId = `LEAD-${Date.now().toString(36).toUpperCase()}-${CryptoService.generateId('x', 3).slice(2).toUpperCase()}`;
    const newLead: WaitlistLead = {
      id: leadId,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: cleanEmail,
      phoneNumber: cleanPhone,
      primaryInterest,
      interests: [primaryInterest],
      customerSegment: input.customerSegment || 'individual',
      consent: Boolean(input.consent),
      consentRecordedAt: now,
      source,
      status: 'NEW',
      country: input.country || 'NG',
      referralCode: input.referralCode,
      utmSource: input.utmSource,
      utmMedium: input.utmMedium,
      utmCampaign: input.utmCampaign,
      utmContent: input.utmContent,
      landingPage: input.landingPage || '/',
      notes: input.notes?.trim(),
      createdAt: now,
      updatedAt: now,
      ipHash,
    };

    this.leads.unshift(newLead);

    await this.recordAudit({
      action: 'LEAD_REGISTERED',
      actor: 'PUBLIC_PROSPECT',
      targetId: newLead.id,
      ipHash,
      details: {
        interest: newLead.primaryInterest,
        segment: newLead.customerSegment,
        source: newLead.source,
      },
      level: 'INFO',
    });

    return { lead: newLead, isDuplicate: false };
  }

  public async getLeads(params: LeadFilterParams = {}): Promise<{
    leads: WaitlistLead[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const page = Math.max(1, Number(params.page) || 1);
    const pageSize = Math.min(5000, Math.max(5, Number(params.pageSize) || 20));

    if (isDatabaseConfigured()) {
      const conditions: string[] = [];
      const values: unknown[] = [];

      if (params.q && params.q.trim().length > 0) {
        values.push(`%${params.q.trim()}%`);
        const idx = values.length;
        conditions.push(
          `(first_name ILIKE $${idx} OR last_name ILIKE $${idx} OR (first_name || ' ' || last_name) ILIKE $${idx} OR email ILIKE $${idx} OR COALESCE(phone_number, '') ILIKE $${idx} OR id ILIKE $${idx} OR COALESCE(referral_code, '') ILIKE $${idx} OR COALESCE(notes, '') ILIKE $${idx})`
        );
      }

      if (params.status && params.status !== 'ALL') {
        values.push(params.status);
        conditions.push(`status = $${values.length}`);
      }

      if (params.interest && params.interest !== 'ALL') {
        values.push(params.interest);
        const idx = values.length;
        conditions.push(`(primary_interest = $${idx} OR $${idx} = ANY(interests))`);
      }

      if (params.source && params.source !== 'ALL') {
        values.push(params.source.toUpperCase());
        conditions.push(`UPPER(source) = $${values.length}`);
      }

      if (params.startDate) {
        const parsed = new Date(params.startDate);
        if (!Number.isNaN(parsed.getTime())) {
          values.push(parsed.toISOString());
          conditions.push(`created_at >= $${values.length}`);
        }
      }

      if (params.endDate) {
        const parsed = new Date(params.endDate);
        if (!Number.isNaN(parsed.getTime())) {
          values.push(parsed.toISOString());
          conditions.push(`created_at <= $${values.length}`);
        }
      }

      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const orderColumn = SORT_COLUMN_MAP[params.sortBy || 'createdAt'] || 'created_at';
      const orderDir = params.sortOrder === 'asc' ? 'ASC' : 'DESC';

      const countRes = await query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM waitlist_leads ${whereSql}`,
        values
      );
      const total = Number(countRes.rows[0]?.count || 0);
      const totalPages = Math.ceil(total / pageSize) || 1;
      const offset = (page - 1) * pageSize;

      const listValues = [...values, pageSize, offset];
      const rowsRes = await query<LeadRow>(
        `SELECT * FROM waitlist_leads ${whereSql} ORDER BY ${orderColumn} ${orderDir} LIMIT $${listValues.length - 1} OFFSET $${listValues.length}`,
        listValues
      );

      return {
        leads: rowsRes.rows.map(mapLeadRow),
        total,
        page,
        pageSize,
        totalPages,
      };
    }

    // In-memory fallback
    this.ensureMemorySeeded();
    let filtered = [...this.leads];

    if (params.q && params.q.trim().length > 0) {
      const q = params.q.trim().toLowerCase();
      filtered = filtered.filter((lead) => {
        const fullName = `${lead.firstName} ${lead.lastName}`.toLowerCase();
        return (
          fullName.includes(q) ||
          lead.email.toLowerCase().includes(q) ||
          (lead.phoneNumber || '').toLowerCase().includes(q) ||
          lead.id.toLowerCase().includes(q) ||
          (lead.referralCode || '').toLowerCase().includes(q) ||
          (lead.notes || '').toLowerCase().includes(q)
        );
      });
    }

    if (params.status && params.status !== 'ALL') {
      filtered = filtered.filter((lead) => lead.status === params.status);
    }

    if (params.interest && params.interest !== 'ALL') {
      filtered = filtered.filter(
        (lead) =>
          lead.primaryInterest === params.interest ||
          lead.interests.includes(params.interest as InterestCategory)
      );
    }

    if (params.source && params.source !== 'ALL') {
      filtered = filtered.filter((lead) => lead.source.toUpperCase() === params.source?.toUpperCase());
    }

    if (params.startDate) {
      const start = new Date(params.startDate).getTime();
      filtered = filtered.filter((lead) => new Date(lead.createdAt).getTime() >= start);
    }
    if (params.endDate) {
      const end = new Date(params.endDate).getTime();
      filtered = filtered.filter((lead) => new Date(lead.createdAt).getTime() <= end);
    }

    const sortBy = params.sortBy || 'createdAt';
    const sortOrder = params.sortOrder || 'desc';

    filtered.sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'createdAt') {
        comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else if (sortBy === 'updatedAt') {
        comparison = new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime();
      } else if (sortBy === 'name') {
        comparison = `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`);
      } else if (sortBy === 'status') {
        comparison = a.status.localeCompare(b.status);
      }
      return sortOrder === 'desc' ? -comparison : comparison;
    });

    const total = filtered.length;
    const clampedPageSize = Math.min(100, Math.max(5, Number(params.pageSize) || 20));
    const effectiveSize = params.pageSize && params.pageSize > 100 ? Math.min(5000, params.pageSize) : clampedPageSize;
    const totalPages = Math.ceil(total / effectiveSize) || 1;
    const startIndex = (page - 1) * effectiveSize;

    return {
      leads: filtered.slice(startIndex, startIndex + effectiveSize),
      total,
      page,
      pageSize: effectiveSize,
      totalPages,
    };
  }

  public async getLeadById(id: string): Promise<WaitlistLead | undefined> {
    if (!id) return undefined;
    if (isDatabaseConfigured()) {
      const res = await query<LeadRow>('SELECT * FROM waitlist_leads WHERE id = $1 LIMIT 1', [id]);
      return res.rows[0] ? mapLeadRow(res.rows[0]) : undefined;
    }

    this.ensureMemorySeeded();
    return this.leads.find((lead) => lead.id === id);
  }

  public async updateLeadStatus(
    id: string,
    newStatus: LeadStatus,
    note?: string,
    actor = 'ADMINISTRATOR'
  ): Promise<WaitlistLead | null> {
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const existingRes = await client.query<LeadRow>(
          'SELECT * FROM waitlist_leads WHERE id = $1 FOR UPDATE',
          [id]
        );
        const existing = existingRes.rows[0];
        if (!existing) return null;

        const now = new Date().toISOString();
        const nextStatusNotes = note ? note.trim() : existing.status_notes;
        const updatedRes = await client.query<LeadRow>(
          `UPDATE waitlist_leads
              SET status = $2,
                  status_notes = $3,
                  updated_at = $4
            WHERE id = $1
            RETURNING *`,
          [id, newStatus, nextStatusNotes, now]
        );

        await this.insertAuditWithClient(client, {
          action: 'LEAD_STATUS_UPDATED',
          actor,
          targetId: id,
          details: {
            previousStatus: existing.status,
            newStatus,
            note: note ? note.slice(0, 100) : undefined,
          },
          level: 'INFO',
        });

        return mapLeadRow(updatedRes.rows[0]);
      });
    }

    this.ensureMemorySeeded();
    const lead = this.leads.find((item) => item.id === id);
    if (!lead) return null;

    const previousStatus = lead.status;
    lead.status = newStatus;
    lead.updatedAt = new Date().toISOString();
    if (note) {
      lead.statusNotes = note.trim();
    }

    await this.recordAudit({
      action: 'LEAD_STATUS_UPDATED',
      actor,
      targetId: lead.id,
      details: {
        previousStatus,
        newStatus,
        note: note ? note.slice(0, 100) : undefined,
      },
      level: 'INFO',
    });

    return lead;
  }

  public async updateLeadNotes(
    id: string,
    notes: string,
    actor = 'ADMINISTRATOR'
  ): Promise<WaitlistLead | null> {
    const trimmed = notes.trim().slice(0, 2000);
    if (isDatabaseConfigured()) {
      return withTransaction(async (client) => {
        const now = new Date().toISOString();
        const updatedRes = await client.query<LeadRow>(
          `UPDATE waitlist_leads
              SET notes = $2,
                  updated_at = $3
            WHERE id = $1
            RETURNING *`,
          [id, trimmed, now]
        );
        if (!updatedRes.rows[0]) return null;

        await this.insertAuditWithClient(client, {
          action: 'LEAD_NOTES_UPDATED',
          actor,
          targetId: id,
          details: { noteLength: trimmed.length },
          level: 'INFO',
        });
        return mapLeadRow(updatedRes.rows[0]);
      });
    }

    this.ensureMemorySeeded();
    const lead = this.leads.find((item) => item.id === id);
    if (!lead) return null;

    lead.notes = trimmed;
    lead.updatedAt = new Date().toISOString();

    await this.recordAudit({
      action: 'LEAD_NOTES_UPDATED',
      actor,
      targetId: lead.id,
      details: { noteLength: trimmed.length },
      level: 'INFO',
    });

    return lead;
  }

  public async getAnalyticsSummary(): Promise<LeadAnalyticsSummary> {
    const byInterest: Record<InterestCategory, number> = {
      BANKING: 0,
      LOANS: 0,
      SAVINGS: 0,
      PAYMENTS: 0,
      INVESTMENTS: 0,
      CRYPTO: 0,
      MERCHANTS: 0,
      AGENTS: 0,
      OTHER: 0,
    };

    const dailyMap = new Map<string, number>();
    const today = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(d.getDate() - i);
      dailyMap.set(d.toISOString().slice(0, 10), 0);
    }

    if (isDatabaseConfigured()) {
      const [statusRes, interestRes, sourceRes, segmentRes, dailyRes] = await Promise.all([
        query<{ status: string; count: string }>(
          'SELECT status, COUNT(*)::text AS count FROM waitlist_leads GROUP BY status'
        ),
        query<{ primary_interest: string; count: string }>(
          'SELECT primary_interest, COUNT(*)::text AS count FROM waitlist_leads GROUP BY primary_interest'
        ),
        query<{ source: string; count: string }>(
          'SELECT source, COUNT(*)::text AS count FROM waitlist_leads GROUP BY source'
        ),
        query<{ customer_segment: string; count: string }>(
          'SELECT customer_segment, COUNT(*)::text AS count FROM waitlist_leads GROUP BY customer_segment'
        ),
        query<{ day: string; count: string }>(
          `SELECT TO_CHAR(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, COUNT(*)::text AS count
             FROM waitlist_leads
            WHERE created_at >= NOW() - INTERVAL '7 days'
            GROUP BY day`
        ),
      ]);

      let totalLeads = 0;
      let newLeads = 0;
      let contactedLeads = 0;
      let qualifiedLeads = 0;
      let convertedLeads = 0;
      let unsubscribedLeads = 0;

      for (const row of statusRes.rows) {
        const c = Number(row.count);
        totalLeads += c;
        if (row.status === 'NEW') newLeads = c;
        else if (row.status === 'CONTACTED') contactedLeads = c;
        else if (row.status === 'QUALIFIED') qualifiedLeads = c;
        else if (row.status === 'CONVERTED') convertedLeads = c;
        else if (row.status === 'UNSUBSCRIBED') unsubscribedLeads = c;
      }

      for (const row of interestRes.rows) {
        const key = row.primary_interest as InterestCategory;
        if (key in byInterest) {
          byInterest[key] = Number(row.count);
        }
      }

      const bySource: Record<string, number> = {};
      for (const row of sourceRes.rows) {
        bySource[row.source] = Number(row.count);
      }

      const bySegment: Record<string, number> = {};
      for (const row of segmentRes.rows) {
        bySegment[row.customer_segment] = Number(row.count);
      }

      for (const row of dailyRes.rows) {
        if (dailyMap.has(row.day)) {
          dailyMap.set(row.day, Number(row.count));
        }
      }

      return {
        totalLeads,
        newLeads,
        contactedLeads,
        qualifiedLeads,
        convertedLeads,
        unsubscribedLeads,
        byInterest,
        bySource,
        bySegment,
        recentDailyTrend: Array.from(dailyMap.entries()).map(([date, count]) => ({ date, count })),
        lastUpdated: new Date().toISOString(),
      };
    }

    this.ensureMemorySeeded();
    const totalLeads = this.leads.length;
    let newLeads = 0;
    let contactedLeads = 0;
    let qualifiedLeads = 0;
    let convertedLeads = 0;
    let unsubscribedLeads = 0;

    const bySource: Record<string, number> = {};
    const bySegment: Record<string, number> = {};

    for (const lead of this.leads) {
      if (lead.status === 'NEW') newLeads++;
      else if (lead.status === 'CONTACTED') contactedLeads++;
      else if (lead.status === 'QUALIFIED') qualifiedLeads++;
      else if (lead.status === 'CONVERTED') convertedLeads++;
      else if (lead.status === 'UNSUBSCRIBED') unsubscribedLeads++;

      byInterest[lead.primaryInterest] = (byInterest[lead.primaryInterest] || 0) + 1;
      bySource[lead.source] = (bySource[lead.source] || 0) + 1;
      bySegment[lead.customerSegment] = (bySegment[lead.customerSegment] || 0) + 1;

      const dateKey = lead.createdAt.slice(0, 10);
      if (dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, (dailyMap.get(dateKey) || 0) + 1);
      }
    }

    return {
      totalLeads,
      newLeads,
      contactedLeads,
      qualifiedLeads,
      convertedLeads,
      unsubscribedLeads,
      byInterest,
      bySource,
      bySegment,
      recentDailyTrend: Array.from(dailyMap.entries()).map(([date, count]) => ({ date, count })),
      lastUpdated: new Date().toISOString(),
    };
  }

  public async exportLeadsCSV(params: LeadFilterParams = {}, actor = 'ADMINISTRATOR'): Promise<string> {
    const { leads } = await this.getLeads({ ...params, page: 1, pageSize: 5000 });

    const sanitizeCell = (val: unknown): string => {
      if (val === null || val === undefined) return '""';
      let str = String(val).replace(/"/g, '""');
      if (/^[=+\-@\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str}"`;
    };

    const headers = [
      'Reference ID',
      'First Name',
      'Last Name',
      'Email Address',
      'Phone Number',
      'Primary Interest',
      'All Interests',
      'Customer Segment',
      'Status',
      'Acquisition Source',
      'UTM Source',
      'UTM Campaign',
      'Consent Accepted',
      'Registration Date',
      'Last Updated',
    ];

    const rows = leads.map((lead) => [
      sanitizeCell(lead.id),
      sanitizeCell(lead.firstName),
      sanitizeCell(lead.lastName),
      sanitizeCell(lead.email),
      sanitizeCell(lead.phoneNumber || 'N/A'),
      sanitizeCell(lead.primaryInterest),
      sanitizeCell(lead.interests.join(', ')),
      sanitizeCell(lead.customerSegment),
      sanitizeCell(lead.status),
      sanitizeCell(lead.source),
      sanitizeCell(lead.utmSource || 'N/A'),
      sanitizeCell(lead.utmCampaign || 'N/A'),
      sanitizeCell(lead.consent ? 'YES' : 'NO'),
      sanitizeCell(lead.createdAt),
      sanitizeCell(lead.updatedAt),
    ]);

    await this.recordAudit({
      action: 'LEAD_CSV_EXPORT_GENERATED',
      actor,
      details: { exportCount: leads.length },
      level: 'INFO',
    });

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }

  public async recordAudit(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<void> {
    const id = CryptoService.generateId('aud', 10);
    const timestamp = new Date().toISOString();

    if (isDatabaseConfigured()) {
      await query(
        `INSERT INTO audit_logs (id, timestamp, action, actor, target_id, ip_hash, details, level)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          id,
          timestamp,
          entry.action,
          entry.actor,
          entry.targetId || null,
          entry.ipHash || null,
          JSON.stringify(entry.details || {}),
          entry.level || 'INFO',
        ]
      );
      return;
    }

    this.auditLogs.unshift({
      id,
      timestamp,
      ...entry,
    });
    if (this.auditLogs.length > 500) {
      this.auditLogs.pop();
    }
  }

  public async getAuditLogs(limit = 50): Promise<AuditLogEntry[]> {
    const safeLimit = Math.min(Math.max(1, limit), 200);
    if (isDatabaseConfigured()) {
      const res = await query<AuditRow>(
        'SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT $1',
        [safeLimit]
      );
      return res.rows.map(mapAuditRow);
    }

    this.ensureMemorySeeded();
    return this.auditLogs.slice(0, safeLimit);
  }

  public async createUnsubscribeToken(leadId: string): Promise<string | null> {
    const lead = await this.getLeadById(leadId);
    if (!lead) return null;

    const token = CryptoService.generateToken('unsub');
    const tokenHash = CryptoService.hashToken(token);

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query('DELETE FROM waitlist_unsubscribe_tokens WHERE lead_id = $1', [leadId]);
        await client.query(
          'INSERT INTO waitlist_unsubscribe_tokens (token_hash, lead_id, created_at) VALUES ($1, $2, $3)',
          [tokenHash, leadId, new Date().toISOString()]
        );
      });
      return token;
    }

    for (const [hash, id] of this.unsubscribeTokens) {
      if (id === leadId) this.unsubscribeTokens.delete(hash);
    }
    this.unsubscribeTokens.set(tokenHash, leadId);
    return token;
  }

  public async unsubscribeByToken(token: string): Promise<{ success: boolean }> {
    if (!token || typeof token !== 'string') return { success: false };
    const tokenHash = CryptoService.hashToken(token);

    if (isDatabaseConfigured()) {
      const res = await query<{ lead_id: string }>(
        'SELECT lead_id FROM waitlist_unsubscribe_tokens WHERE token_hash = $1 LIMIT 1',
        [tokenHash]
      );
      const leadId = res.rows[0]?.lead_id;
      if (!leadId) return { success: false };

      const lead = await this.getLeadById(leadId);
      if (!lead) return { success: false };

      if (lead.status !== 'UNSUBSCRIBED') {
        await this.updateLeadStatus(
          leadId,
          'UNSUBSCRIBED',
          'Recipient unsubscribed from waitlist email updates.',
          'EMAIL_PREFERENCE'
        );
      }
      return { success: true };
    }

    this.ensureMemorySeeded();
    const leadId = this.unsubscribeTokens.get(tokenHash);
    if (!leadId) return { success: false };
    const lead = this.leads.find((item) => item.id === leadId);
    if (!lead) return { success: false };

    if (lead.status !== 'UNSUBSCRIBED') {
      await this.updateLeadStatus(
        leadId,
        'UNSUBSCRIBED',
        'Recipient unsubscribed from waitlist email updates.',
        'EMAIL_PREFERENCE'
      );
    }

    return { success: true };
  }
}

export const leadStore = new LeadStoreService();
