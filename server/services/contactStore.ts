/**
 * Beyond Financials - Contact Enquiry Persistent Data Store
 *
 * Persists public contact enquiries to PostgreSQL (`contact_enquiries`)
 * with unified audit logging in `audit_logs` and a hermetic in-memory fallback.
 */

import { isDatabaseConfigured, query, withTransaction } from '../db/pool';
import { CryptoService } from './cryptoService';
import { leadStore } from './leadStore';

export type ContactEnquiryStatus = 'PENDING_REVIEW' | 'ROUTED' | 'RESOLVED';

export const VALID_CONTACT_STATUSES: ContactEnquiryStatus[] = [
  'PENDING_REVIEW',
  'ROUTED',
  'RESOLVED',
];

export interface StoredContactMessage {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  category: string;
  subject?: string;
  message: string;
  consentAccepted: boolean;
  status: ContactEnquiryStatus;
  submittedAt: string;
  ipHash?: string;
  source: string;
}

export interface CreateContactInput {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  category: string;
  subject?: string;
  message: string;
  consentAccepted: boolean;
  ip?: string;
  source?: string;
}

interface ContactRow {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone_number: string | null;
  category: string;
  subject: string | null;
  message: string;
  consent_accepted: boolean;
  status: string;
  source: string;
  ip_hash: string | null;
  submitted_at: Date | string;
}

function mapContactRow(row: ContactRow): StoredContactMessage {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phoneNumber: row.phone_number ?? undefined,
    category: row.category,
    subject: row.subject ?? undefined,
    message: row.message,
    consentAccepted: Boolean(row.consent_accepted),
    status: row.status as ContactEnquiryStatus,
    submittedAt:
      row.submitted_at instanceof Date
        ? row.submitted_at.toISOString()
        : new Date(row.submitted_at).toISOString(),
    ipHash: row.ip_hash ?? undefined,
    source: row.source,
  };
}

class ContactStoreService {
  private contacts: StoredContactMessage[] = [];

  public async createContactEnquiry(input: CreateContactInput): Promise<StoredContactMessage> {
    const referenceId = `BF-CNT-${Date.now().toString(36).toUpperCase()}-${CryptoService.generateId('c', 3).slice(2).toUpperCase()}`;
    const submittedAt = new Date().toISOString();
    const ipHash = CryptoService.hashIp(input.ip);

    const record: StoredContactMessage = {
      id: referenceId,
      firstName: input.firstName.trim(),
      lastName: input.lastName.trim(),
      email: input.email.trim().toLowerCase(),
      phoneNumber: input.phoneNumber ? input.phoneNumber.trim() : undefined,
      category: input.category,
      subject: input.subject ? input.subject.trim().slice(0, 150) : undefined,
      message: input.message.trim(),
      consentAccepted: Boolean(input.consentAccepted),
      status: 'PENDING_REVIEW',
      submittedAt,
      ipHash,
      source: input.source || 'web_portal_contact_form',
    };

    if (isDatabaseConfigured()) {
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO contact_enquiries (
             id, first_name, last_name, email, phone_number, category, subject, message,
             consent_accepted, status, source, ip_hash, submitted_at, updated_at
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $7, $8,
             $9, $10, $11, $12, $13, $13
           )`,
          [
            record.id,
            record.firstName,
            record.lastName,
            record.email,
            record.phoneNumber || null,
            record.category,
            record.subject || null,
            record.message,
            record.consentAccepted,
            record.status,
            record.source,
            record.ipHash || null,
            record.submittedAt,
          ]
        );

        await client.query(
          `INSERT INTO audit_logs (id, timestamp, action, actor, target_id, ip_hash, details, level)
           VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'INFO')`,
          [
            CryptoService.generateId('aud', 10),
            submittedAt,
            'CONTACT_ENQUIRY_RECORDED',
            'PUBLIC_PROSPECT',
            record.id,
            record.ipHash || null,
            JSON.stringify({ enquiryId: record.id, category: record.category }),
          ]
        );
      });
      return record;
    }

    this.contacts.unshift(record);
    await leadStore.recordAudit({
      action: 'CONTACT_ENQUIRY_RECORDED',
      actor: 'PUBLIC_PROSPECT',
      targetId: record.id,
      ipHash: record.ipHash,
      details: { enquiryId: record.id, category: record.category },
      level: 'INFO',
    });

    return record;
  }

  public async getContactEnquiries(params: {
    status?: ContactEnquiryStatus | 'ALL';
    category?: string;
    limit?: number;
  } = {}): Promise<StoredContactMessage[]> {
    const safeLimit = Math.min(Math.max(1, Number(params.limit) || 50), 200);

    if (isDatabaseConfigured()) {
      const conditions: string[] = [];
      const values: unknown[] = [];

      if (params.status && params.status !== 'ALL') {
        values.push(params.status);
        conditions.push(`status = $${values.length}`);
      }
      if (params.category && params.category !== 'ALL') {
        values.push(params.category);
        conditions.push(`category = $${values.length}`);
      }

      values.push(safeLimit);
      const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const res = await query<ContactRow>(
        `SELECT * FROM contact_enquiries ${whereSql} ORDER BY submitted_at DESC LIMIT $${values.length}`,
        values
      );
      return res.rows.map(mapContactRow);
    }

    let items = [...this.contacts];
    if (params.status && params.status !== 'ALL') {
      items = items.filter((item) => item.status === params.status);
    }
    if (params.category && params.category !== 'ALL') {
      items = items.filter((item) => item.category === params.category);
    }
    return items.slice(0, safeLimit);
  }

  public async updateContactStatus(
    id: string,
    status: ContactEnquiryStatus,
    actor = 'ADMINISTRATOR'
  ): Promise<StoredContactMessage | null> {
    if (isDatabaseConfigured()) {
      const res = await query<ContactRow>(
        `UPDATE contact_enquiries
            SET status = $2, updated_at = $3
          WHERE id = $1
          RETURNING *`,
        [id, status, new Date().toISOString()]
      );
      if (!res.rows[0]) return null;
      await leadStore.recordAudit({
        action: 'CONTACT_STATUS_UPDATED',
        actor,
        targetId: id,
        details: { status },
        level: 'INFO',
      });
      return mapContactRow(res.rows[0]);
    }

    const found = this.contacts.find((item) => item.id === id);
    if (!found) return null;
    found.status = status;
    await leadStore.recordAudit({
      action: 'CONTACT_STATUS_UPDATED',
      actor,
      targetId: id,
      details: { status },
      level: 'INFO',
    });
    return found;
  }
}

export const contactStore = new ContactStoreService();
