/**
 * Beyond Financials - High-DPI Single-Page Transaction Receipt Image Engine
 *
 * Generates a deterministic, print-studio-quality single-page PNG receipt
 * (1200 × 1680 portrait template) via HTML5 Canvas 2D so users can share or
 * download any transaction receipt as an image across mobile, PWA, and desktop
 * without fragile DOM-to-canvas CSS rendering issues.
 */

import {
  CustomerStatementEntry,
  formatKoboToNgn,
  formatTransactionTypeLabel,
} from '../types/ledger';
import { PayoutRequest } from '../types/savingsPayments';
import { BillPaymentRecord, formatBillCategoryLabel } from '../types/bills';
import { getReceiptPartyDetails, formatWalletAccountDisplay } from './walletTransferViewModel';
import { getPayoutStatusMeta } from './payoutViewModel';
import {
  BILL_FULFILLMENT_DISCLOSURE,
  formatBillTimestamp,
  maskCustomerIdentifier,
} from './billsViewModel';

export type ReceiptTone = 'success' | 'warning' | 'danger' | 'neutral';

export interface ReceiptDetailRow {
  label: string;
  value: string;
  subvalue?: string;
  mono?: boolean;
  emphasize?: boolean;
  valueTone?: 'default' | 'emerald' | 'amber' | 'rose' | 'navy';
}

export interface ReceiptCallout {
  title: string;
  body: string;
  code?: string;
  footnote?: string;
  tone: 'amber' | 'rose' | 'blue';
}

export interface ReceiptImagePayload {
  documentLabel: string;
  statusLabel: string;
  statusTone: ReceiptTone;
  amountText: string;
  amountTone?: 'default' | 'emerald' | 'amber';
  amountStrikethrough?: boolean;
  subtitle: string;
  reference: string;
  timestampIso: string;
  stampTitle: string;
  stampSubtitle?: string;
  rows: ReceiptDetailRow[];
  callout?: ReceiptCallout;
  footnote: string;
  shareTitle: string;
  shareSummaryText: string;
  filenameSlug: string;
}

export interface ReceiptShareResult {
  method: 'native-share' | 'clipboard-and-download' | 'download-fallback' | 'cancelled';
  message: string;
}

const PAGE_WIDTH = 1200;
const PAGE_HEIGHT = 1680;
const CARD_MARGIN_X = 40;
const CARD_MARGIN_Y = 36;
const CARD_X = CARD_MARGIN_X;
const CARD_Y = CARD_MARGIN_Y;
const CARD_W = PAGE_WIDTH - CARD_MARGIN_X * 2;
const CARD_H = PAGE_HEIGHT - CARD_MARGIN_Y * 2;
const CARD_RADIUS = 24;

const FONT_DISPLAY = '"Plus Jakarta Sans", "Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_SANS = '"Plus Jakarta Sans", "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const FONT_MONO = '"JetBrains Mono", "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function sanitizeFilename(input: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  return cleaned || 'transaction';
}

export function formatReceiptFilename(slug: string): string {
  return `beyond-financials-receipt-${sanitizeFilename(slug)}.png`;
}

function formatReadableTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return ['—'];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushEllipsized = (line: string) => {
    let trimmed = line;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    return `${trimmed}…`;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      // Single very long token (e.g., UUID or reference)
      let chunk = word;
      while (chunk.length > 1 && ctx.measureText(chunk).width > maxWidth) {
        chunk = chunk.slice(0, -1);
      }
      lines.push(chunk);
      current = word.slice(chunk.length);
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = pushEllipsized(lines[maxLines - 1]);
        return lines.slice(0, maxLines);
      }
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) {
        lines[maxLines - 1] = pushEllipsized(lines[maxLines - 1]);
        return lines.slice(0, maxLines);
      }
    }
  }

  if (current) {
    if (lines.length >= maxLines) {
      lines[maxLines - 1] = pushEllipsized(lines[maxLines - 1]);
    } else if (ctx.measureText(current).width > maxWidth) {
      lines.push(pushEllipsized(current));
    } else {
      lines.push(current);
    }
  }

  return lines.slice(0, maxLines);
}

function loadBrandLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 1500);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = '/logo-icon.png';
  });
}

function drawFallbackBrandMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.save();
  roundedRectPath(ctx, x, y, size, size, 16);
  ctx.fillStyle = '#0046AD';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#FBBF24';
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(size * 0.56)}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('B', x + size / 2, y + size / 2 + 2);
  ctx.restore();
}

function getTonePalette(tone: ReceiptTone): {
  bg: string;
  fg: string;
  ring: string;
  icon: 'check' | 'clock' | 'alert';
} {
  switch (tone) {
    case 'success':
      return { bg: '#ECFDF5', fg: '#047857', ring: '#A7F3D0', icon: 'check' };
    case 'warning':
      return { bg: '#FFFBEB', fg: '#B45309', ring: '#FDE68A', icon: 'clock' };
    case 'danger':
      return { bg: '#FFF1F2', fg: '#BE123C', ring: '#FECDD3', icon: 'alert' };
    default:
      return { bg: '#EFF6FF', fg: '#0046AD', ring: '#BFDBFE', icon: 'check' };
  }
}

function drawStatusEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  tone: ReceiptTone
) {
  const palette = getTonePalette(tone);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = palette.bg;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = palette.ring;
  ctx.stroke();

  ctx.strokeStyle = palette.fg;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (palette.icon === 'check') {
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.36, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.08, cy + r * 0.3);
    ctx.lineTo(cx + r * 0.38, cy - r * 0.26);
    ctx.stroke();
  } else if (palette.icon === 'clock') {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.22);
    ctx.lineTo(cx, cy + r * 0.04);
    ctx.lineTo(cx + r * 0.18, cy + r * 0.14);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.32);
    ctx.lineTo(cx, cy + r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.32, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = palette.fg;
    ctx.fill();
  }
  ctx.restore();
}

export async function renderReceiptToPngBlob(payload: ReceiptImagePayload): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('Receipt image rendering is only available in the browser.');
  }

  // Ensure loaded web fonts are ready when supported
  if (document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 400)),
      ]);
    } catch {
      // Proceed with fallback system fonts
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = PAGE_WIDTH;
  canvas.height = PAGE_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize graphics canvas for receipt export.');
  }

  const logoImg = await loadBrandLogoImage();

  // 1. Soft neutral single-page backdrop
  ctx.fillStyle = '#EEF2F7';
  ctx.fillRect(0, 0, PAGE_WIDTH, PAGE_HEIGHT);

  // 2. Document Card Surface with clean elevation
  ctx.save();
  ctx.shadowColor = 'rgba(0, 27, 64, 0.10)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  roundedRectPath(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, CARD_RADIUS);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  // Clip all interior layers neatly inside the rounded document card
  ctx.save();
  roundedRectPath(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, CARD_RADIUS);
  ctx.clip();

  // 3. Institutional Navy Header Band
  const headerH = 196;
  const headerGrad = ctx.createLinearGradient(CARD_X, CARD_Y, CARD_X + CARD_W, CARD_Y + headerH);
  headerGrad.addColorStop(0, '#001635');
  headerGrad.addColorStop(0.6, '#001B40');
  headerGrad.addColorStop(1, '#002C6A');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(CARD_X, CARD_Y, CARD_W, headerH);

  // Subtle architectural diagonal accent lines in header
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1.5;
  for (let i = -2; i < 16; i += 1) {
    const startX = CARD_X + i * 90;
    ctx.beginPath();
    ctx.moveTo(startX, CARD_Y + headerH);
    ctx.lineTo(startX + 140, CARD_Y);
    ctx.stroke();
  }
  ctx.restore();

  // Crisp gold accent rule at bottom of header
  ctx.fillStyle = '#FBBF24';
  ctx.fillRect(CARD_X, CARD_Y + headerH - 4, CARD_W, 4);

  // Brand lockup (Left)
  const padX = 64;
  const logoSize = 68;
  const logoX = CARD_X + padX;
  const logoY = CARD_Y + (headerH - logoSize) / 2 - 2;
  if (logoImg) {
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
  } else {
    drawFallbackBrandMark(ctx, logoX, logoY, logoSize);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 30px ${FONT_DISPLAY}`;
  ctx.fillText('BEYOND FINANCIALS', logoX + logoSize + 20, logoY + 34);

  ctx.fillStyle = '#94A3B8';
  ctx.font = `600 17px ${FONT_SANS}`;
  ctx.fillText('beyondfinancials.ng  ·  Official Digital Receipt', logoX + logoSize + 20, logoY + 60);

  // Document classification & Ref (Right)
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FBBF24';
  ctx.font = `700 16px ${FONT_SANS}`;
  ctx.fillText(payload.documentLabel.toUpperCase(), CARD_X + CARD_W - padX, logoY + 28);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = `600 18px ${FONT_MONO}`;
  const refShort =
    payload.reference.length > 26 ? `${payload.reference.slice(0, 25)}…` : payload.reference;
  ctx.fillText(refShort, CARD_X + CARD_W - padX, logoY + 58);

  // 4. Hero Settlement Summary Band
  const heroTop = CARD_Y + headerH;
  const heroH = 248;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(CARD_X, heroTop, CARD_W, heroH);

  const centerX = CARD_X + CARD_W / 2;
  const statusPalette = getTonePalette(payload.statusTone);

  // Status icon + uppercase tracked status text
  drawStatusEmblem(ctx, centerX, heroTop + 56, 26, payload.statusTone);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = statusPalette.fg;
  ctx.font = `700 17px ${FONT_SANS}`;
  ctx.fillText(payload.statusLabel.toUpperCase(), centerX, heroTop + 112);

  // Hero Amount
  const amountColor =
    payload.amountTone === 'emerald'
      ? '#047857'
      : payload.amountTone === 'amber'
        ? '#B45309'
        : '#001B40';
  ctx.fillStyle = amountColor;
  ctx.font = `800 56px ${FONT_MONO}`;
  const amountY = heroTop + 178;
  ctx.fillText(payload.amountText, centerX, amountY);

  if (payload.amountStrikethrough) {
    const metrics = ctx.measureText(payload.amountText);
    ctx.strokeStyle = 'rgba(180, 83, 9, 0.55)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(centerX - metrics.width / 2 - 4, amountY - 18);
    ctx.lineTo(centerX + metrics.width / 2 + 4, amountY - 18);
    ctx.stroke();
  }

  // Subtitle (Type · Date)
  ctx.fillStyle = '#475569';
  ctx.font = `500 19px ${FONT_SANS}`;
  const subtitleLines = wrapLines(ctx, payload.subtitle, CARD_W - padX * 2, 1);
  ctx.fillText(subtitleLines[0], centerX, heroTop + 218);

  // 5. Perforated Receipt Divider with Clean Side Notches
  const tearY = heroTop + heroH;
  ctx.save();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(CARD_X + 26, tearY);
  ctx.lineTo(CARD_X + CARD_W - 26, tearY);
  ctx.stroke();
  ctx.restore();

  // Semicircular notches matching outer canvas mat
  ctx.fillStyle = '#EEF2F7';
  ctx.beginPath();
  ctx.arc(CARD_X, tearY, 16, -Math.PI / 2, Math.PI / 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(CARD_X + CARD_W, tearY, 16, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.fill();

  // 6. Optional Highlight Callout (e.g., Electricity Token / Pending Notice / Rejection Reason)
  const footerH = 158;
  const footerTop = CARD_Y + CARD_H - footerH;
  let contentY = tearY + 36;

  if (payload.callout) {
    const calloutStyles =
      payload.callout.tone === 'rose'
        ? { bg: '#FFF1F2', border: '#FECDD3', title: '#9F1239', text: '#881337' }
        : payload.callout.tone === 'blue'
          ? { bg: '#EFF6FF', border: '#BFDBFE', title: '#0046AD', text: '#1E3A8A' }
          : { bg: '#FFFBEB', border: '#FDE68A', title: '#92400E', text: '#78350F' };

    const calloutW = CARD_W - padX * 2;
    const innerPad = 24;
    ctx.font = `500 17px ${FONT_SANS}`;
    const bodyLines = payload.callout.body
      ? wrapLines(ctx, payload.callout.body, calloutW - innerPad * 2, 2)
      : [];
    const footnoteLines = payload.callout.footnote
      ? wrapLines(ctx, payload.callout.footnote, calloutW - innerPad * 2, 2)
      : [];

    const calloutH =
      46 +
      (payload.callout.code ? 44 : 0) +
      bodyLines.length * 24 +
      footnoteLines.length * 22 +
      16;

    roundedRectPath(ctx, CARD_X + padX, contentY, calloutW, calloutH, 14);
    ctx.fillStyle = calloutStyles.bg;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = calloutStyles.border;
    ctx.stroke();

    let cy = contentY + 30;
    ctx.textAlign = 'left';
    ctx.fillStyle = calloutStyles.title;
    ctx.font = `700 15px ${FONT_SANS}`;
    ctx.fillText(payload.callout.title.toUpperCase(), CARD_X + padX + innerPad, cy);
    cy += 10;

    if (payload.callout.code) {
      cy += 32;
      ctx.fillStyle = '#001B40';
      ctx.font = `800 28px ${FONT_MONO}`;
      ctx.fillText(payload.callout.code, CARD_X + padX + innerPad, cy);
      cy += 6;
    }

    ctx.fillStyle = calloutStyles.text;
    ctx.font = `500 17px ${FONT_SANS}`;
    for (const line of bodyLines) {
      cy += 23;
      ctx.fillText(line, CARD_X + padX + innerPad, cy);
    }

    if (footnoteLines.length > 0) {
      ctx.font = `500 15px ${FONT_SANS}`;
      for (const line of footnoteLines) {
        cy += 21;
        ctx.fillText(line, CARD_X + padX + innerPad, cy);
      }
    }

    contentY += calloutH + 24;
  }

  // 7. Section Heading for Ledger Details
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = `700 15px ${FONT_SANS}`;
  ctx.fillText('TRANSACTION DETAILS', CARD_X + padX, contentY + 8);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(CARD_X + padX, contentY + 22);
  ctx.lineTo(CARD_X + CARD_W - padX, contentY + 22);
  ctx.stroke();

  contentY += 32;

  // 8. Structured Detail Rows — dynamically paced so all rows fit cleanly on ONE page
  const availableRowsHeight = Math.max(240, footerTop - contentY - 24);
  const rows = payload.rows.slice(0, 14);
  const baseRowHeight = Math.min(72, Math.max(48, Math.floor(availableRowsHeight / Math.max(rows.length, 1))));
  const compactMode = baseRowHeight < 58;

  const labelFontSize = compactMode ? 18 : 20;
  const valueFontSize = compactMode ? 19 : 21;
  const subvalueFontSize = compactMode ? 15 : 16;
  const maxValWidth = CARD_W - padX * 2 - 330;

  let rowY = contentY;
  rows.forEach((row, index) => {
    const isLast = index === rows.length - 1;
    const h = baseRowHeight;

    if (row.emphasize) {
      roundedRectPath(ctx, CARD_X + padX - 16, rowY + 3, CARD_W - padX * 2 + 32, h - 6, 12);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
    }

    // Left Label
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = row.emphasize ? '#001B40' : '#64748B';
    ctx.font = `${row.emphasize ? '700' : '500'} ${labelFontSize}px ${FONT_SANS}`;
    const labelCenterY = rowY + h / 2;
    ctx.fillText(row.label, CARD_X + padX, labelCenterY);

    // Right Value (+ optional subvalue or 2-line wrap)
    const valColor =
      row.valueTone === 'emerald'
        ? '#047857'
        : row.valueTone === 'amber'
          ? '#B45309'
          : row.valueTone === 'rose'
            ? '#BE123C'
            : '#001B40';

    ctx.textAlign = 'right';
    ctx.fillStyle = valColor;
    ctx.font = `${row.emphasize ? '800' : '600'} ${valueFontSize}px ${row.mono ? FONT_MONO : FONT_SANS}`;

    if (row.subvalue) {
      const topLine = wrapLines(ctx, row.value, maxValWidth, 1)[0];
      ctx.fillText(topLine, CARD_X + CARD_W - padX, rowY + h * 0.36);

      ctx.fillStyle = '#64748B';
      ctx.font = `500 ${subvalueFontSize}px ${FONT_MONO}`;
      const subLine = wrapLines(ctx, row.subvalue, maxValWidth, 1)[0];
      ctx.fillText(subLine, CARD_X + CARD_W - padX, rowY + h * 0.72);
    } else {
      const wrapped = wrapLines(ctx, row.value, maxValWidth, 2);
      if (wrapped.length === 1) {
        ctx.fillText(wrapped[0], CARD_X + CARD_W - padX, labelCenterY);
      } else {
        ctx.fillText(wrapped[0], CARD_X + CARD_W - padX, rowY + h * 0.35);
        ctx.fillText(wrapped[1], CARD_X + CARD_W - padX, rowY + h * 0.70);
      }
    }

    // Hairline Divider
    if (!isLast && !row.emphasize) {
      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(CARD_X + padX, rowY + h);
      ctx.lineTo(CARD_X + CARD_W - padX, rowY + h);
      ctx.stroke();
    }

    rowY += h;
  });

  // 9. Institutional Footer & Verification Stamp Band
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(CARD_X, footerTop, CARD_W, footerH);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(CARD_X, footerTop);
  ctx.lineTo(CARD_X + CARD_W, footerTop);
  ctx.stroke();

  // Compliance Footnote (Left)
  const stampW = 280;
  const footnoteMaxW = CARD_W - padX * 2 - stampW - 32;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#475569';
  ctx.font = `500 16px ${FONT_SANS}`;
  const footLines = wrapLines(ctx, payload.footnote, footnoteMaxW, 3);
  let fy = footerTop + 44;
  for (const line of footLines) {
    ctx.fillText(line, CARD_X + padX, fy);
    fy += 23;
  }

  ctx.fillStyle = '#0046AD';
  ctx.font = `700 15px ${FONT_SANS}`;
  ctx.fillText('support@beyondfinancials.ng  ·  beyondfinancials.ng', CARD_X + padX, footerTop + footerH - 26);

  // Official Verification Stamp (Right)
  const stampX = CARD_X + CARD_W - padX - stampW;
  const stampY = footerTop + 32;
  const stampH = 92;
  const isWarningStamp = payload.statusTone === 'warning' || payload.statusTone === 'danger';
  const stampBorder = isWarningStamp ? '#D97706' : '#0046AD';
  const stampBg = isWarningStamp ? '#FFFBEB' : '#EFF6FF';
  const stampText = isWarningStamp ? '#B45309' : '#001B40';

  roundedRectPath(ctx, stampX, stampY, stampW, stampH, 12);
  ctx.fillStyle = stampBg;
  ctx.fill();
  ctx.lineWidth = 1.75;
  ctx.strokeStyle = stampBorder;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = stampText;
  ctx.font = `800 14px ${FONT_SANS}`;
  ctx.fillText(payload.stampTitle.toUpperCase(), stampX + stampW / 2, stampY + 38);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 13px ${FONT_MONO}`;
  const stampSub = payload.stampSubtitle || payload.timestampIso.slice(0, 19).replace('T', ' ') + ' UTC';
  ctx.fillText(stampSub, stampX + stampW / 2, stampY + 64);

  ctx.restore(); // end card clip

  // Outer crisp border around card
  roundedRectPath(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, CARD_RADIUS);
  ctx.strokeStyle = '#DCE3EC';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode receipt image as PNG.'));
          return;
        }
        resolve(blob);
      },
      'image/png',
      1.0
    );
  });
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadReceiptAsImage(
  payload: ReceiptImagePayload
): Promise<{ filename: string }> {
  const blob = await renderReceiptToPngBlob(payload);
  const filename = formatReceiptFilename(payload.filenameSlug);
  triggerBlobDownload(blob, filename);
  return { filename };
}

export async function shareReceiptAsImage(
  payload: ReceiptImagePayload
): Promise<ReceiptShareResult> {
  const blob = await renderReceiptToPngBlob(payload);
  const filename = formatReceiptFilename(payload.filenameSlug);

  // 1. Native Web Share API with PNG image file (mobile iOS/Android, PWA, Safari, modern Chrome)
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof File !== 'undefined'
  ) {
    const file = new File([blob], filename, { type: 'image/png' });
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;

    if (canShareFiles) {
      try {
        await navigator.share({
          title: payload.shareTitle,
          text: payload.shareSummaryText,
          files: [file],
        });
        return {
          method: 'native-share',
          message: 'Receipt image shared.',
        };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return {
            method: 'cancelled',
            message: '',
          };
        }
        // Fall through to clipboard + download fallback if share was rejected by iframe permissions
      }
    }
  }

  // 2. Desktop / iframe fallback: copy PNG image to clipboard (when permitted) AND download PNG
  let copiedImage = false;
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      copiedImage = true;
    } catch {
      copiedImage = false;
    }
  }

  triggerBlobDownload(blob, filename);

  if (copiedImage) {
    return {
      method: 'clipboard-and-download',
      message: 'Receipt image copied & saved — paste or attach to share.',
    };
  }

  return {
    method: 'download-fallback',
    message: 'Receipt image downloaded — ready to share.',
  };
}

// ============================================================================
// DOMAIN RECEIPT PAYLOAD BUILDERS
// ============================================================================

export function buildWalletReceiptPayload(params: {
  entry: CustomerStatementEntry;
  accountNumber: string;
  accountHolderName: string;
}): ReceiptImagePayload {
  const { entry, accountNumber, accountHolderName } = params;
  const isCredit = entry.direction === 'CREDIT';
  const isReversed = entry.status === 'REVERSED';
  const party = getReceiptPartyDetails({ entry, accountHolderName, accountNumber });
  const typeLabel = formatTransactionTypeLabel(entry.transactionType);
  const formattedLocalDate = formatReadableTimestamp(entry.postedAt);
  const signedAmount = `${isCredit ? '+' : '-'}${formatKoboToNgn(entry.amountKobo)}`;

  const rows: ReceiptDetailRow[] = [
    {
      label: party.primaryLabel,
      value: party.primaryName,
      subvalue: party.primarySublabel,
    },
  ];

  if (party.secondaryLabel && party.secondaryValue) {
    rows.push({
      label: party.secondaryLabel,
      value: party.secondaryValue,
    });
  }

  rows.push(
    {
      label: 'Transaction Type',
      value: `${typeLabel} (${isCredit ? 'Credit' : 'Debit'})`,
    },
    {
      label: 'Transfer Amount',
      value: formatKoboToNgn(entry.amountKobo),
      mono: true,
    },
    {
      label: 'Service Fee',
      value: formatKoboToNgn(entry.feeKobo),
      mono: true,
      valueTone: entry.feeKobo === 0 ? 'emerald' : 'default',
    }
  );

  if (party.totalDebitKobo !== null) {
    rows.push({
      label: 'Total Debit',
      value: formatKoboToNgn(party.totalDebitKobo),
      mono: true,
      emphasize: true,
    });
  }

  rows.push(
    {
      label: 'Available Balance After',
      value: formatKoboToNgn(entry.balanceAfterKobo),
      mono: true,
      emphasize: party.totalDebitKobo === null,
    },
    {
      label: 'Narration',
      value: entry.narration || typeLabel,
    },
    {
      label: 'Reference',
      value: entry.reference,
      mono: true,
    },
    {
      label: 'Ledger Transaction ID',
      value: entry.transactionId,
      mono: true,
    },
    {
      label: 'UTC Timestamp',
      value: entry.postedAt,
      mono: true,
    }
  );

  return {
    documentLabel: 'Transaction Receipt',
    statusLabel: isReversed ? 'Transaction Reversed' : 'Posted & Settled',
    statusTone: isReversed ? 'warning' : 'success',
    amountText: signedAmount,
    amountTone: isCredit ? 'emerald' : 'default',
    amountStrikethrough: isReversed,
    subtitle: `${typeLabel} · ${formattedLocalDate}`,
    reference: entry.reference,
    timestampIso: entry.postedAt,
    stampTitle: isReversed ? 'Reversed Entry' : 'Verified Ledger Record',
    rows,
    footnote:
      'Generated from the immutable Beyond Financials double-entry NGN ledger. Keep your reference ID for reconciliation or support enquiries.',
    shareTitle: `Beyond Financials Receipt — ${entry.reference}`,
    shareSummaryText: `Beyond Financials Transaction Receipt (${signedAmount}) · Ref: ${entry.reference}`,
    filenameSlug: entry.reference,
  };
}

export function buildPayoutReceiptPayload(params: {
  payout: PayoutRequest;
  accountHolderName: string;
}): ReceiptImagePayload {
  const { payout, accountHolderName } = params;
  const statusMeta = getPayoutStatusMeta(payout.status);
  const totalDebitKobo = payout.amountKobo + payout.feeKobo;
  const isSettled = payout.status === 'SETTLED';
  const isRejected = payout.status === 'REJECTED';
  const isPending = payout.status === 'PENDING_REVIEW';

  const rows: ReceiptDetailRow[] = [
    {
      label: 'Source Wallet',
      value: accountHolderName,
      subvalue: `NGN Wallet #${payout.walletAccountNumber}`,
    },
    {
      label: 'Destination Bank',
      value: `${payout.bankName} (${payout.bankCode})`,
      subvalue: `NUBAN ${formatWalletAccountDisplay(payout.destinationAccountNumber)}`,
    },
    {
      label: 'Recipient Name',
      value: payout.destinationAccountName,
      subvalue: isPending ? 'Customer-entered (pending Treasury verification)' : undefined,
    },
  ];

  if (isSettled && payout.externalReference) {
    rows.push({
      label: 'Bank / NIP Settlement Ref',
      value: payout.externalReference,
      mono: true,
      valueTone: 'emerald',
    });
  }

  rows.push(
    {
      label: 'Principal Amount',
      value: formatKoboToNgn(payout.amountKobo),
      mono: true,
    },
    {
      label: 'Settlement Fee',
      value: formatKoboToNgn(payout.feeKobo),
      mono: true,
    },
    {
      label: isRejected ? 'Total Refunded to Wallet' : 'Total Wallet Debit',
      value: `${isRejected ? '+' : ''}${formatKoboToNgn(totalDebitKobo)}`,
      mono: true,
      emphasize: true,
      valueTone: isRejected ? 'emerald' : 'default',
    },
    {
      label: 'Narration',
      value: payout.narration,
    },
    {
      label: 'Request Reference',
      value: payout.reference,
      mono: true,
    },
    {
      label: 'Hold Ledger ID',
      value: payout.holdTransactionId,
      mono: true,
    }
  );

  if (payout.settlementTransactionId) {
    rows.push({
      label: isRejected ? 'Refund Ledger ID' : 'Settlement Ledger ID',
      value: payout.settlementTransactionId,
      mono: true,
    });
  }

  rows.push({
    label: isSettled && payout.reviewedAt ? 'Confirmed Settled' : 'Submitted',
    value: formatReadableTimestamp(payout.reviewedAt || payout.createdAt),
    mono: true,
  });

  const callout: ReceiptCallout | undefined = isPending
    ? {
        title: 'Request Acknowledgement — Not a Settlement Receipt',
        body: 'Funds are held in suspense custody awaiting manual Treasury bank disbursement. A final settlement receipt will appear once bank settlement is confirmed.',
        tone: 'amber',
      }
    : isRejected && payout.rejectionReason
      ? {
          title: 'Treasury Rejection Reason',
          body: payout.rejectionReason,
          tone: 'rose',
        }
      : undefined;

  return {
    documentLabel: statusMeta.documentTitle,
    statusLabel: statusMeta.label,
    statusTone: isSettled ? 'success' : isRejected ? 'danger' : 'warning',
    amountText: formatKoboToNgn(payout.amountKobo),
    amountTone: isSettled ? 'default' : isRejected ? 'amber' : 'default',
    subtitle: `${payout.bankName} · ${formatReadableTimestamp(payout.reviewedAt || payout.createdAt)}`,
    reference: payout.reference,
    timestampIso: payout.reviewedAt || payout.createdAt,
    stampTitle: isSettled
      ? 'Verified Settlement'
      : isRejected
        ? 'Refunded to Wallet'
        : 'Request Acknowledgement',
    rows,
    callout,
    footnote: isSettled
      ? 'Confirmed external bank settlement backed by the Beyond Financials double-entry NGN ledger. Keep your settlement reference for bank reconciliation.'
      : isRejected
        ? 'This request was declined during Treasury review. Both principal and settlement fee were credited back to your NGN wallet.'
        : 'This acknowledgement confirms your payout request is queued in suspense custody. It is not proof of external bank disbursement.',
    shareTitle: `Beyond Financials ${statusMeta.documentTitle} — ${payout.reference}`,
    shareSummaryText: `Beyond Financials ${statusMeta.documentTitle} (${formatKoboToNgn(payout.amountKobo)} to ${payout.destinationAccountName}) · Ref: ${payout.reference}`,
    filenameSlug: payout.reference,
  };
}

export function buildBillReceiptPayload(params: {
  bill: BillPaymentRecord;
  showFullIdentifier?: boolean;
}): ReceiptImagePayload {
  const { bill, showFullIdentifier = false } = params;
  const isRefunded = bill.status === 'REFUNDED';
  const identifierDisplay = showFullIdentifier
    ? bill.customerIdentifier
    : maskCustomerIdentifier(bill.customerIdentifier, bill.category);

  const rows: ReceiptDetailRow[] = [
    {
      label: 'Service Provider',
      value: bill.billerName,
      subvalue: formatBillCategoryLabel(bill.category),
    },
  ];

  if (bill.planName) {
    rows.push({
      label: 'Plan / Bouquet',
      value: bill.planName,
    });
  }

  rows.push({
    label: 'Customer Identifier',
    value: identifierDisplay,
    subvalue: bill.customerLabel || 'Customer-provided',
    mono: true,
  });

  rows.push(
    {
      label: 'Bill Principal',
      value: formatKoboToNgn(bill.amountKobo),
      mono: true,
    },
    {
      label: 'Convenience Fee',
      value: formatKoboToNgn(bill.feeKobo),
      mono: true,
    },
    {
      label: 'Total Wallet Debit',
      value: formatKoboToNgn(bill.totalDebitKobo),
      mono: true,
      emphasize: true,
    },
    {
      label: 'Reference',
      value: bill.reference,
      mono: true,
    },
    {
      label: 'Ledger Journal ID',
      value: bill.ledgerTransactionId,
      mono: true,
    }
  );

  if (bill.refundTransactionId) {
    rows.push({
      label: 'Refund Journal ID',
      value: bill.refundTransactionId,
      mono: true,
      valueTone: 'amber',
    });
  }

  rows.push({
    label: 'UTC Timestamp',
    value: bill.createdAt,
    mono: true,
  });

  const callout: ReceiptCallout | undefined = bill.fulfillmentToken
    ? {
        title: BILL_FULFILLMENT_DISCLOSURE.electricityTokenLabel,
        code: bill.fulfillmentToken,
        body: bill.unitsDescription || '',
        footnote: BILL_FULFILLMENT_DISCLOSURE.electricityTokenFootnote,
        tone: 'amber',
      }
    : isRefunded
      ? {
          title: `Full Principal + Fee Refunded (${formatKoboToNgn(bill.totalDebitKobo)})`,
          body: bill.refundReason || 'Refunded back to your Beyond Financials NGN wallet.',
          tone: 'amber',
        }
      : undefined;

  return {
    documentLabel: 'Utility Bill Receipt',
    statusLabel: isRefunded ? 'Refunded to Wallet' : `Ledger Settled · ${BILL_FULFILLMENT_DISCLOSURE.badgeLabel}`,
    statusTone: isRefunded ? 'warning' : 'success',
    amountText: `-${formatKoboToNgn(bill.totalDebitKobo)}`,
    amountTone: isRefunded ? 'amber' : 'default',
    amountStrikethrough: isRefunded,
    subtitle: `${bill.billerName} · ${formatBillTimestamp(bill.createdAt)}`,
    reference: bill.reference,
    timestampIso: bill.createdAt,
    stampTitle: isRefunded ? 'Refunded Record' : 'Verified Ledger Record',
    rows,
    callout,
    footnote: BILL_FULFILLMENT_DISCLOSURE.receiptFootnote,
    shareTitle: `Beyond Financials Utility Bill Receipt — ${bill.reference}`,
    shareSummaryText: `Beyond Financials Utility Bill Receipt (${bill.billerName}, ${formatKoboToNgn(bill.totalDebitKobo)}) · Ref: ${bill.reference}`,
    filenameSlug: bill.reference,
  };
}

export function buildVaultMoveReceiptPayload(params: {
  mode: 'deposit' | 'withdraw';
  vaultName: string;
  amountKobo: number;
  penaltyKobo: number;
  newVaultBalanceKobo?: number;
  reference: string;
  narration?: string;
  timestampIso?: string;
}): ReceiptImagePayload {
  const isDeposit = params.mode === 'deposit';
  const ts = params.timestampIso || new Date().toISOString();
  const netKobo = isDeposit ? params.amountKobo : Math.max(0, params.amountKobo - params.penaltyKobo);

  const rows: ReceiptDetailRow[] = [
    {
      label: 'From',
      value: isDeposit ? 'Beyond Financials NGN Wallet' : params.vaultName,
    },
    {
      label: 'To',
      value: isDeposit ? params.vaultName : 'Beyond Financials NGN Wallet',
    },
    {
      label: isDeposit ? 'Contribution Amount' : 'Gross Withdrawal',
      value: formatKoboToNgn(params.amountKobo),
      mono: true,
    },
    {
      label: params.penaltyKobo > 0 ? 'Early-Break Fee' : 'Service Fee',
      value: formatKoboToNgn(params.penaltyKobo),
      mono: true,
      valueTone: params.penaltyKobo > 0 ? 'amber' : 'emerald',
    },
    {
      label: isDeposit ? 'Net Added to Vault' : 'Net Credited to Wallet',
      value: formatKoboToNgn(netKobo),
      mono: true,
      emphasize: true,
      valueTone: isDeposit ? 'default' : 'emerald',
    },
  ];

  if (typeof params.newVaultBalanceKobo === 'number') {
    rows.push({
      label: 'Updated Vault Balance',
      value: formatKoboToNgn(params.newVaultBalanceKobo),
      mono: true,
    });
  }

  rows.push(
    {
      label: 'Narration',
      value: params.narration || (isDeposit ? `Contribution to ${params.vaultName}` : `Withdrawal from ${params.vaultName}`),
    },
    {
      label: 'Ledger Reference',
      value: params.reference,
      mono: true,
    },
    {
      label: 'UTC Timestamp',
      value: ts,
      mono: true,
    }
  );

  return {
    documentLabel: 'Savings Ledger Receipt',
    statusLabel: 'Posted & Settled',
    statusTone: 'success',
    amountText: `${isDeposit ? '-' : '+'}${formatKoboToNgn(netKobo)}`,
    amountTone: isDeposit ? 'default' : 'emerald',
    subtitle: `${isDeposit ? 'Vault Contribution' : 'Vault Withdrawal'} · ${formatReadableTimestamp(ts)}`,
    reference: params.reference,
    timestampIso: ts,
    stampTitle: 'Verified Ledger Record',
    rows,
    footnote:
      'Generated from the immutable Beyond Financials double-entry NGN custody ledger. Keep your reference ID for reconciliation or support enquiries.',
    shareTitle: `Beyond Financials Savings Receipt — ${params.reference}`,
    shareSummaryText: `Beyond Financials ${isDeposit ? 'Vault Contribution' : 'Vault Withdrawal'} (${formatKoboToNgn(netKobo)}) · Ref: ${params.reference}`,
    filenameSlug: params.reference,
  };
}

export function buildLoanRepaymentReceiptPayload(params: {
  loanReference: string;
  productName: string;
  amountKobo: number;
  interestPaidKobo: number;
  principalPaidKobo: number;
  remainingBalanceKobo: number;
  ledgerTransactionId: string;
  loanStatusLabel: string;
  timestampIso?: string;
}): ReceiptImagePayload {
  const ts = params.timestampIso || new Date().toISOString();

  const rows: ReceiptDetailRow[] = [
    {
      label: 'Credit Facility',
      value: params.productName,
      subvalue: `Facility Ref: ${params.loanReference}`,
    },
    {
      label: 'Facility Status',
      value: params.loanStatusLabel,
    },
    {
      label: 'Amount Debited',
      value: formatKoboToNgn(params.amountKobo),
      mono: true,
      emphasize: true,
    },
    {
      label: 'Interest Applied',
      value: formatKoboToNgn(params.interestPaidKobo),
      mono: true,
    },
    {
      label: 'Principal Reduced',
      value: formatKoboToNgn(params.principalPaidKobo),
      mono: true,
    },
    {
      label: 'Updated Loan Balance',
      value: formatKoboToNgn(params.remainingBalanceKobo),
      mono: true,
      valueTone: params.remainingBalanceKobo === 0 ? 'emerald' : 'default',
    },
    {
      label: 'Ledger Transaction ID',
      value: params.ledgerTransactionId,
      mono: true,
    },
    {
      label: 'UTC Timestamp',
      value: ts,
      mono: true,
    },
  ];

  return {
    documentLabel: 'Loan Repayment Receipt',
    statusLabel: 'Repayment Posted & Settled',
    statusTone: 'success',
    amountText: `-${formatKoboToNgn(params.amountKobo)}`,
    subtitle: `${params.productName} · ${formatReadableTimestamp(ts)}`,
    reference: params.ledgerTransactionId,
    timestampIso: ts,
    stampTitle: 'Verified Ledger Record',
    rows,
    footnote:
      'Generated from the immutable Beyond Financials double-entry NGN ledger. Interest-first allocation applied per facility terms.',
    shareTitle: `Beyond Financials Loan Repayment Receipt — ${params.loanReference}`,
    shareSummaryText: `Beyond Financials Loan Repayment (${formatKoboToNgn(params.amountKobo)}) for ${params.loanReference}`,
    filenameSlug: `${params.loanReference}-repayment`,
  };
}

export function buildInvestmentReceiptPayload(params: {
  mode: 'subscription' | 'redemption';
  instrumentName: string;
  positionReference: string;
  amountKobo: number;
  feeKobo?: number;
  ledgerTransactionId: string;
  timestampIso?: string;
}): ReceiptImagePayload {
  const isSubscription = params.mode === 'subscription';
  const ts = params.timestampIso || new Date().toISOString();
  const feeKobo = params.feeKobo ?? 0;

  const rows: ReceiptDetailRow[] = [
    {
      label: 'Instrument',
      value: params.instrumentName,
    },
    {
      label: 'Position Reference',
      value: params.positionReference,
      mono: true,
    },
    {
      label: isSubscription ? 'Principal Allocated' : 'Net Credited to Wallet',
      value: formatKoboToNgn(params.amountKobo),
      mono: true,
      emphasize: true,
      valueTone: isSubscription ? 'default' : 'emerald',
    },
    {
      label: isSubscription ? 'Subscription Fee' : 'Early Exit Fee',
      value: formatKoboToNgn(feeKobo),
      mono: true,
      valueTone: feeKobo === 0 ? 'emerald' : 'amber',
    },
    {
      label: 'Ledger Reference',
      value: params.ledgerTransactionId,
      mono: true,
    },
    {
      label: 'UTC Timestamp',
      value: ts,
      mono: true,
    },
  ];

  return {
    documentLabel: isSubscription ? 'Investment Subscription Receipt' : 'Investment Redemption Receipt',
    statusLabel: isSubscription ? 'Subscription Confirmed' : 'Redemption Settled',
    statusTone: 'success',
    amountText: `${isSubscription ? '-' : '+'}${formatKoboToNgn(params.amountKobo)}`,
    amountTone: isSubscription ? 'default' : 'emerald',
    subtitle: `${params.instrumentName} · ${formatReadableTimestamp(ts)}`,
    reference: params.positionReference,
    timestampIso: ts,
    stampTitle: 'Verified Custody Record',
    rows,
    footnote:
      'Generated from the immutable Beyond Financials double-entry custody ledger. Keep your position reference for portfolio reconciliation.',
    shareTitle: `Beyond Financials Investment Receipt — ${params.positionReference}`,
    shareSummaryText: `Beyond Financials ${isSubscription ? 'Investment Subscription' : 'Investment Redemption'} (${formatKoboToNgn(params.amountKobo)}) · Ref: ${params.positionReference}`,
    filenameSlug: params.positionReference,
  };
}
