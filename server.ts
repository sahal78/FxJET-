import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  DEFAULT_PROFILE,
  normalizeUrl,
  type LinkPageData,
  type PageItem,
  type SubscriptionPlan,
} from './src/data/defaultProfile.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.join(DATA_DIR, 'site-state.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

interface StoredAiAccessCode {
  id: string;
  codeHash: string;
  codeHint: string;
  label: string;
  planLabel: string;
  createdAt: string;
  expiresAt: number;
  revoked: boolean;
}

interface StoredPaymentRequest {
  id: string;
  claimHash: string;
  kind?: 'subscription' | 'formation';
  planId: string;
  planLabel: string;
  formationId?: string;
  formationTitle?: string;
  durationDays: number;
  amount: number;
  currency: string;
  contact: string;
  reference: string;
  provider?: 'manual' | 'saspay';
  saspaySessionId?: string;
  saspayPaymentId?: string;
  charged?: string;
  netAmount?: string;
  checkoutUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  approvedAt?: string;
  codeId?: string;
  expiresAt?: number;
  sealedCode?: string;
}

interface StoredState {
  profile: LinkPageData;
  adminHash: string | null;
  aiAccessCodes: StoredAiAccessCode[];
  paymentRequests: StoredPaymentRequest[];
}

function sanitizeStoredCodes(raw: unknown): StoredAiAccessCode[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).flatMap((entry): StoredAiAccessCode[] => {
    if (!entry || typeof entry !== 'object') return [];
    const r = entry as Record<string, unknown>;
    if (
      typeof r.id !== 'string' ||
      typeof r.codeHash !== 'string' ||
      typeof r.expiresAt !== 'number'
    ) {
      return [];
    }
    return [
      {
        id: r.id.slice(0, 80),
        codeHash: r.codeHash.slice(0, 128),
        codeHint: typeof r.codeHint === 'string' ? r.codeHint.slice(0, 20) : 'FX-****',
        label: typeof r.label === 'string' ? r.label.slice(0, 80) : '',
        planLabel:
          typeof r.planLabel === 'string' ? r.planLabel.slice(0, 60) : 'Abonnement IA',
        createdAt:
          typeof r.createdAt === 'string'
            ? r.createdAt.slice(0, 40)
            : new Date().toISOString(),
        expiresAt: r.expiresAt,
        revoked: Boolean(r.revoked),
      },
    ];
  });
}

function sanitizeStoredPayments(raw: unknown): StoredPaymentRequest[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 200).flatMap((entry): StoredPaymentRequest[] => {
    if (!entry || typeof entry !== 'object') return [];
    const r = entry as Record<string, unknown>;
    if (
      typeof r.id !== 'string' ||
      typeof r.claimHash !== 'string' ||
      typeof r.planLabel !== 'string'
    ) {
      return [];
    }
    const status =
      r.status === 'approved' || r.status === 'rejected' ? r.status : 'pending';
    return [
      {
        id: r.id.slice(0, 80),
        claimHash: r.claimHash.slice(0, 128),
        kind: r.kind === 'formation' ? 'formation' : 'subscription',
        planId: typeof r.planId === 'string' ? r.planId.slice(0, 80) : '',
        planLabel: r.planLabel.slice(0, 60),
        formationId:
          typeof r.formationId === 'string' ? r.formationId.slice(0, 80) : undefined,
        formationTitle:
          typeof r.formationTitle === 'string'
            ? r.formationTitle.slice(0, 160)
            : undefined,
        durationDays:
          typeof r.durationDays === 'number' && Number.isFinite(r.durationDays)
            ? Math.max(1, Math.min(366, Math.round(r.durationDays)))
            : 7,
        amount:
          typeof r.amount === 'number' && Number.isFinite(r.amount)
            ? Math.max(0, r.amount)
            : 0,
        currency:
          typeof r.currency === 'string' ? r.currency.slice(0, 20) : 'FCFA',
        contact: typeof r.contact === 'string' ? r.contact.slice(0, 80) : '',
        reference:
          typeof r.reference === 'string' ? r.reference.slice(0, 120) : '',
        provider: r.provider === 'saspay' ? 'saspay' : 'manual',
        saspaySessionId:
          typeof r.saspaySessionId === 'string'
            ? r.saspaySessionId.slice(0, 120)
            : undefined,
        saspayPaymentId:
          typeof r.saspayPaymentId === 'string'
            ? r.saspayPaymentId.slice(0, 120)
            : undefined,
        charged:
          typeof r.charged === 'string' ? r.charged.slice(0, 40) : undefined,
        netAmount:
          typeof r.netAmount === 'string' ? r.netAmount.slice(0, 40) : undefined,
        checkoutUrl:
          typeof r.checkoutUrl === 'string'
            ? normalizeUrl(r.checkoutUrl.slice(0, 500)) ?? undefined
            : undefined,
        status,
        createdAt:
          typeof r.createdAt === 'string'
            ? r.createdAt.slice(0, 40)
            : new Date().toISOString(),
        approvedAt:
          typeof r.approvedAt === 'string' ? r.approvedAt.slice(0, 40) : undefined,
        codeId: typeof r.codeId === 'string' ? r.codeId.slice(0, 80) : undefined,
        expiresAt:
          typeof r.expiresAt === 'number' && Number.isFinite(r.expiresAt)
            ? r.expiresAt
            : undefined,
        sealedCode:
          typeof r.sealedCode === 'string'
            ? r.sealedCode.slice(0, 300)
            : undefined,
      },
    ];
  });
}

function readState(): StoredState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(
        fs.readFileSync(STATE_FILE, 'utf8')
      ) as Partial<StoredState>;
      return {
        profile: parsed.profile
          ? sanitizeProfile(parsed.profile)
          : DEFAULT_PROFILE,
        adminHash: typeof parsed.adminHash === 'string' ? parsed.adminHash : null,
        aiAccessCodes: sanitizeStoredCodes(parsed.aiAccessCodes),
        paymentRequests: sanitizeStoredPayments(parsed.paymentRequests),
      };
    }
  } catch {
    // Fall back to default state if state file is unreadable
  }
  return {
    profile: DEFAULT_PROFILE,
    adminHash: null,
    aiAccessCodes: [],
    paymentRequests: [],
  };
}

function writeState(next: StoredState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmpFile, STATE_FILE);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(password: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function normalizeAccessCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashAccessCode(normalizedCode: string): string {
  return crypto.createHash('sha256').update(normalizedCode).digest('hex');
}

function generateReadableAccessCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i++) {
    chars += alphabet[bytes[i] % alphabet.length];
  }
  return `FX-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

function getCodeSealKey(): Buffer {
  return crypto
    .createHash('sha256')
    .update(`fxjet-seal:${SESSION_SECRET}`)
    .digest();
}

function sealAccessCode(rawCode: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getCodeSealKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(rawCode, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

function unsealAccessCode(sealed: string | undefined): string | null {
  if (!sealed) return null;
  const parts = sealed.split(':');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const ciphertext = Buffer.from(parts[2], 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getCodeSealKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

function signTokenPayload(payloadObj: Record<string, unknown>): string {
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyTokenPayload(
  req: express.Request
): { role?: string; exp?: number; codeId?: string; planLabel?: string } | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payloadB64)
      .digest();
    const actualSig = Buffer.from(sigB64, 'base64url');
    if (expectedSig.length !== actualSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, actualSig)) return null;

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { role?: string; exp?: number; codeId?: string; planLabel?: string };
    if (typeof payload.exp !== 'number' || payload.exp <= Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function issueAdminToken(): string {
  return signTokenPayload({ role: 'owner', exp: Date.now() + TOKEN_TTL_MS });
}

function issueSubscriberToken(code: StoredAiAccessCode): string {
  return signTokenPayload({
    role: 'subscriber',
    codeId: code.id,
    planLabel: code.planLabel,
    exp: code.expiresAt,
  });
}

function isAuthorizedOwner(req: express.Request): boolean {
  const payload = verifyTokenPayload(req);
  return Boolean(payload && payload.role === 'owner');
}

function isAuthorizedForAi(
  req: express.Request,
  state: StoredState
): { authorized: boolean; mode: 'owner' | 'subscriber' | 'open' } {
  if (state.profile.aiSubscriptionRequired === false) {
    return { authorized: true, mode: 'open' };
  }
  const payload = verifyTokenPayload(req);
  if (!payload) return { authorized: false, mode: 'open' };
  if (payload.role === 'owner') {
    return { authorized: true, mode: 'owner' };
  }
  if (payload.role === 'subscriber' && typeof payload.codeId === 'string') {
    const match = state.aiAccessCodes.find((c) => c.id === payload.codeId);
    if (match && !match.revoked && match.expiresAt > Date.now()) {
      return { authorized: true, mode: 'subscriber' };
    }
  }
  return { authorized: false, mode: 'open' };
}

function sanitizeProfile(input: Partial<LinkPageData>): LinkPageData {
  const str = (v: unknown, max = 500): string =>
    typeof v === 'string' ? v.slice(0, max) : '';

  const items: PageItem[] = Array.isArray(input.items)
    ? input.items.slice(0, 40).flatMap((raw): PageItem[] => {
        if (!raw || typeof raw !== 'object') return [];
        const r = raw as unknown as Record<string, unknown>;
        const id = str(r.id, 80) || crypto.randomUUID();
        if (r.kind === 'title') {
          return [{ id, kind: 'title', title: str(r.title, 120) }];
        }
        if (r.kind === 'formation') {
          const rawUrl = normalizeUrl(str(r.url, 1000)) ?? '';
          const cleanUrl = rawUrl.toLowerCase().includes('chariow') ? '' : rawUrl;
          return [
            {
              id,
              kind: 'formation',
              title: str(r.title, 160),
              subtitle: str(r.subtitle, 200) || undefined,
              description: str(r.description, 1000) || undefined,
              url: cleanUrl,
              accessUrl: normalizeUrl(str(r.accessUrl, 1000)) ?? undefined,
              accessMessage: str(r.accessMessage, 600) || undefined,
              image: normalizeUrl(str(r.image, 1500000)) ?? undefined,
              price:
                typeof r.price === 'number' && Number.isFinite(r.price)
                  ? r.price
                  : undefined,
              oldPrice:
                typeof r.oldPrice === 'number' && Number.isFinite(r.oldPrice)
                  ? r.oldPrice
                  : undefined,
              currency: str(r.currency, 20) || undefined,
              cta: str(r.cta, 40) || undefined,
              promoOn: Boolean(r.promoOn),
              promoEnd: str(r.promoEnd, 60) || undefined,
            },
          ];
        }
        if (r.kind === 'link') {
          return [
            {
              id,
              kind: 'link',
              title: str(r.title, 160),
              subtitle: str(r.subtitle, 200) || undefined,
              url: normalizeUrl(str(r.url, 1000)) ?? '',
            },
          ];
        }
        return [];
      })
    : DEFAULT_PROFILE.items;

  const reviews = Array.isArray(input.reviews)
    ? input.reviews.slice(0, 30).flatMap((raw) => {
        if (!raw || typeof raw !== 'object') return [];
        const r = raw as unknown as Record<string, unknown>;
        return [{ author: str(r.author, 80), text: str(r.text, 600) }];
      })
    : DEFAULT_PROFILE.reviews;

  const faq = Array.isArray(input.faq)
    ? input.faq.slice(0, 30).flatMap((raw) => {
        if (!raw || typeof raw !== 'object') return [];
        const r = raw as unknown as Record<string, unknown>;
        return [{ q: str(r.q, 240), a: str(r.a, 1200) }];
      })
    : DEFAULT_PROFILE.faq;

  const highlights = Array.isArray(input.highlights)
    ? input.highlights
        .slice(0, 10)
        .filter((h): h is string => typeof h === 'string')
        .map((h) => h.slice(0, 80))
    : [];

  const plans: SubscriptionPlan[] = Array.isArray(input.plans)
    ? input.plans.slice(0, 12).flatMap((raw): SubscriptionPlan[] => {
        if (!raw || typeof raw !== 'object') return [];
        const r = raw as unknown as Record<string, unknown>;
        const price =
          typeof r.price === 'number' && Number.isFinite(r.price)
            ? Math.max(0, r.price)
            : 0;
        const oldPrice =
          typeof r.oldPrice === 'number' &&
          Number.isFinite(r.oldPrice) &&
          r.oldPrice > price
            ? r.oldPrice
            : undefined;
        return [
          {
            id: str(r.id, 80) || crypto.randomUUID(),
            duration: str(r.duration, 60) || '1 semaine',
            price,
            oldPrice,
            currency: str(r.currency, 16) || 'FCFA',
            subtitle: str(r.subtitle, 140) || undefined,
            featured: Boolean(r.featured),
            badgeText: str(r.badgeText, 40) || undefined,
            url: normalizeUrl(str(r.url, 1000)) ?? undefined,
            cta: str(r.cta, 40) || undefined,
          },
        ];
      })
    : DEFAULT_PROFILE.plans ?? [];

  return {
    name: str(input.name, 80) || DEFAULT_PROFILE.name,
    bio: str(input.bio, 300),
    verified:
      typeof input.verified === 'boolean'
        ? input.verified
        : DEFAULT_PROFILE.verified,
    avatar: normalizeUrl(str(input.avatar, 1500000)) ?? '',
    highlights,
    supportUrl: normalizeUrl(str(input.supportUrl, 500)) ?? '',
    brandName: str(input.brandName, 60),
    brandUrl: normalizeUrl(str(input.brandUrl, 500)) ?? '',
    aiSubscriptionRequired:
      typeof input.aiSubscriptionRequired === 'boolean'
        ? input.aiSubscriptionRequired
        : true,
    paymentInstructions:
      str(input.paymentInstructions, 500) || DEFAULT_PROFILE.paymentInstructions,
    plans,
    items,
    reviews,
    faq,
  };
}

function resolveDurationDaysFromPlan(duration: string): number {
  const lower = duration.toLowerCase();
  const numMatch = lower.match(/\d+/);
  const qty = numMatch ? Math.max(1, Number(numMatch[0])) : 1;
  if (lower.includes('semaine')) return Math.min(366, qty * 7);
  if (lower.includes('mois')) return Math.min(366, qty * 30);
  if (lower.includes('an')) return Math.min(366, qty * 365);
  if (lower.includes('jour')) return Math.min(366, qty);
  return 7;
}

const loginAttempts = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (loginAttempts.get(ip) ?? []).filter(
    (ts) => now - ts < 5 * 60 * 1000
  );
  if (recent.length >= 8) {
    loginAttempts.set(ip, recent);
    return true;
  }
  recent.push(now);
  loginAttempts.set(ip, recent);
  return false;
}

interface LiveQuote {
  symbol: string;
  price: string;
  change24h?: string;
  high24h?: string;
  low24h?: string;
  source: string;
}

async function fetchLiveQuote(
  asset: string,
  market: string
): Promise<LiveQuote | null> {
  const clean = asset.trim().toUpperCase();

  try {
    if (market === 'crypto') {
      const base = clean.replace(/\/?USDT$/i, '').replace(/[^A-Z0-9]/g, '');
      if (!base) return null;
      const pair = `${base}USDT`;
      const res = await fetch(
        `https://api.binance.com/api/v3/ticker/24hr?symbol=${encodeURIComponent(pair)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          symbol: string;
          lastPrice: string;
          priceChangePercent: string;
          highPrice: string;
          lowPrice: string;
        };
        const formatUsd = (val: string) => {
          const n = Number(val);
          if (Number.isNaN(n)) return val;
          return n >= 100
            ? n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
            : n.toLocaleString('fr-FR', { maximumFractionDigits: 4 });
        };
        return {
          symbol: `${base}/USDT`,
          price: `$${formatUsd(data.lastPrice)}`,
          change24h: `${Number(data.priceChangePercent) >= 0 ? '+' : ''}${Number(data.priceChangePercent).toFixed(2)}%`,
          high24h: `$${formatUsd(data.highPrice)}`,
          low24h: `$${formatUsd(data.lowPrice)}`,
          source: 'Binance Spot',
        };
      }
    }

    if (market === 'forex') {
      const normalized = clean.replace(/\s+/g, '');
      if (normalized.includes('EUR/USD') || normalized === 'EURUSD') {
        const res = await fetch(
          'https://api.frankfurter.app/latest?from=EUR&to=USD',
          { signal: AbortSignal.timeout(4000) }
        );
        if (res.ok) {
          const data = (await res.json()) as { rates?: { USD?: number } };
          if (data.rates?.USD) {
            return {
              symbol: 'EUR/USD',
              price: data.rates.USD.toFixed(4),
              source: 'BCE / Frankfurter',
            };
          }
        }
      }
      if (normalized.includes('GBP/USD') || normalized === 'GBPUSD') {
        const res = await fetch(
          'https://api.frankfurter.app/latest?from=GBP&to=USD',
          { signal: AbortSignal.timeout(4000) }
        );
        if (res.ok) {
          const data = (await res.json()) as { rates?: { USD?: number } };
          if (data.rates?.USD) {
            return {
              symbol: 'GBP/USD',
              price: data.rates.USD.toFixed(4),
              source: 'BCE / Frankfurter',
            };
          }
        }
      }
    }

    if (market === 'p2p') {
      const res = await fetch(
        'https://api.frankfurter.app/latest?from=EUR&to=USD',
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const data = (await res.json()) as { rates?: { USD?: number } };
        if (data.rates?.USD) {
          // EUR/XOF is fixed at 655.957 FCFA
          const usdInCfa = 655.957 / data.rates.USD;
          return {
            symbol: 'USDT / XOF (Réf. officielle)',
            price: `${Math.round(usdInCfa).toLocaleString('fr-FR')} FCFA`,
            source: 'Parité EUR/XOF + Frankfurter',
          };
        }
      }
    }
  } catch {
    return null;
  }

  return null;
}

interface CandleBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

function mapTimeframeToBinanceInterval(timeframe: string): string {
  const upper = timeframe.toUpperCase();
  if (upper.includes('M5')) return '5m';
  if (upper.includes('M15')) return '15m';
  if (upper.includes('M30')) return '30m';
  if (upper.includes('1J')) return '1d';
  if (upper.includes('1S')) return '1w';
  return '4h';
}

function resolveBinanceKlineSymbol(asset: string, market: string): string | null {
  const clean = asset.trim().toUpperCase().replace(/\s+/g, '');
  if (!clean) return null;

  if (market === 'crypto' || market === 'p2p') {
    const base = clean.replace(/\/?(USDT|FCFA|XOF|XAF)$/i, '').replace(/[^A-Z0-9]/g, '');
    if (!base || base === 'USDT') return null;
    return `${base}USDT`;
  }

  if (market === 'forex') {
    if (clean.includes('XAU') || clean.includes('GOLD') || clean === 'OR') {
      return 'PAXGUSDT';
    }
    if (clean.includes('EUR/USD') || clean === 'EURUSD') {
      return 'EURUSDT';
    }
  }

  return null;
}

function resolveDerivSymbol(asset: string): { code: string; label: string } | null {
  const clean = asset.trim().toUpperCase().replace(/\s+/g, ' ');
  if (!clean) return null;

  const isOneSec = clean.includes('1S') || clean.includes('1HZ');
  if (clean.includes('100') && (clean.includes('VOL') || clean.includes('V100') || clean.includes('R_100') || clean.includes('1HZ100'))) {
    return isOneSec
      ? { code: '1HZ100V', label: 'Volatility 100 (1s)' }
      : { code: 'R_100', label: 'Volatility 100' };
  }
  if (clean.includes('75') && (clean.includes('VOL') || clean.includes('V75') || clean.includes('R_75') || clean.includes('1HZ75'))) {
    return isOneSec
      ? { code: '1HZ75V', label: 'Volatility 75 (1s)' }
      : { code: 'R_75', label: 'Volatility 75' };
  }
  if (clean.includes('50') && (clean.includes('VOL') || clean.includes('V50') || clean.includes('R_50') || clean.includes('1HZ50'))) {
    return isOneSec
      ? { code: '1HZ50V', label: 'Volatility 50 (1s)' }
      : { code: 'R_50', label: 'Volatility 50' };
  }
  if (clean.includes('25') && (clean.includes('VOL') || clean.includes('V25') || clean.includes('R_25') || clean.includes('1HZ25'))) {
    return isOneSec
      ? { code: '1HZ25V', label: 'Volatility 25 (1s)' }
      : { code: 'R_25', label: 'Volatility 25' };
  }
  if (clean.includes('10') && (clean.includes('VOL') || clean.includes('V10') || clean.includes('R_10') || clean.includes('1HZ10'))) {
    return isOneSec
      ? { code: '1HZ10V', label: 'Volatility 10 (1s)' }
      : { code: 'R_10', label: 'Volatility 10' };
  }
  if (clean.includes('BOOM')) {
    if (clean.includes('300')) return { code: 'BOOM300N', label: 'Boom 300' };
    if (clean.includes('500')) return { code: 'BOOM500', label: 'Boom 500' };
    return { code: 'BOOM1000', label: 'Boom 1000' };
  }
  if (clean.includes('CRASH')) {
    if (clean.includes('300')) return { code: 'CRASH300N', label: 'Crash 300' };
    if (clean.includes('500')) return { code: 'CRASH500', label: 'Crash 500' };
    return { code: 'CRASH1000', label: 'Crash 1000' };
  }
  if (clean.includes('STEP') || clean === 'STPRNG') {
    return { code: 'stpRNG', label: 'Step Index' };
  }
  if (clean.includes('JUMP') || clean.startsWith('JD')) {
    if (clean.includes('100')) return { code: 'JD100', label: 'Jump 100' };
    if (clean.includes('75')) return { code: 'JD75', label: 'Jump 75' };
    if (clean.includes('50')) return { code: 'JD50', label: 'Jump 50' };
    if (clean.includes('25')) return { code: 'JD25', label: 'Jump 25' };
    return { code: 'JD10', label: 'Jump 10' };
  }

  return null;
}

function mapTimeframeToDerivGranularity(timeframe: string): {
  granularity: number;
  label: string;
} {
  const upper = timeframe.toUpperCase();
  if (upper.includes('M5')) return { granularity: 300, label: '5m' };
  if (upper.includes('M15')) return { granularity: 900, label: '15m' };
  if (upper.includes('M30')) return { granularity: 1800, label: '30m' };
  if (upper.includes('1J')) return { granularity: 86400, label: '1d' };
  if (upper.includes('1S')) return { granularity: 86400, label: '1d' };
  return { granularity: 3600, label: '1h' };
}

async function fetchDerivData(
  asset: string,
  timeframe: string
): Promise<{
  quote: LiveQuote;
  interval: string;
  candles: CandleBar[];
} | null> {
  const resolved = resolveDerivSymbol(asset);
  if (!resolved || typeof WebSocket === 'undefined') return null;

  const { granularity, label } = mapTimeframeToDerivGranularity(timeframe);

  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const finish = (
      val: { quote: LiveQuote; interval: string; candles: CandleBar[] } | null
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // Ignore close error
      }
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), 2200);

    try {
      ws = new WebSocket('wss://ws.derivws.com/websockets/v3?app_id=1089');
      ws.onopen = () => {
        ws?.send(
          JSON.stringify({
            ticks_history: resolved.code,
            adjust_start_time: 1,
            count: 48,
            end: 'latest',
            granularity,
            style: 'candles',
          })
        );
      };
      ws.onmessage = (ev) => {
        try {
          const payload = JSON.parse(String(ev.data)) as {
            error?: unknown;
            candles?: Array<{
              epoch: number;
              open: number;
              high: number;
              low: number;
              close: number;
            }>;
          };
          if (payload.error || !Array.isArray(payload.candles) || !payload.candles.length) {
            finish(null);
            return;
          }
          const candles: CandleBar[] = payload.candles.map((c) => ({
            time: Number(c.epoch) * 1000,
            open: Number(c.open),
            high: Number(c.high),
            low: Number(c.low),
            close: Number(c.close),
          }));
          const first = candles[0];
          const last = candles[candles.length - 1];
          const pct =
            first.open > 0
              ? ((last.close - first.open) / first.open) * 100
              : 0;
          const high48 = Math.max(...candles.map((c) => c.high));
          const low48 = Math.min(...candles.map((c) => c.low));
          const fmt = (n: number) =>
            n >= 100
              ? n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })
              : n.toLocaleString('fr-FR', { maximumFractionDigits: 4 });

          finish({
            quote: {
              symbol: resolved.label,
              price: fmt(last.close),
              change24h: `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`,
              high24h: fmt(high48),
              low24h: fmt(low48),
              source: 'Deriv Synthetics',
            },
            interval: label,
            candles,
          });
        } catch {
          finish(null);
        }
      };
      ws.onerror = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

async function fetchCandles(
  asset: string,
  market: string,
  timeframe: string
): Promise<{ interval: string; candles: CandleBar[] } | null> {
  const symbol = resolveBinanceKlineSymbol(asset, market);
  if (!symbol) return null;

  const interval = mapTimeframeToBinanceInterval(timeframe);
  try {
    const res = await fetch(
      `https://api.binance.com/api/v3/klines?symbol=${encodeURIComponent(symbol)}&interval=${interval}&limit=48`,
      { signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<[number, string, string, string, string]>;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const candles: CandleBar[] = rows.map((row) => ({
      time: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
    }));

    return { interval, candles };
  } catch {
    return null;
  }
}

const SASPAY_API_BASE = 'https://api.saspay.me/api/v1';

function getSasPayConfig(): {
  apiKey: string;
  baseUrl: string;
  mode: 'test' | 'live';
} | null {
  const apiKey = (process.env.SASPAY_API_KEY ?? '').trim();
  if (!apiKey) return null;
  const overrideBase = (process.env.SASPAY_API_BASE ?? '').trim().replace(/\/+$/, '');
  const baseUrl = overrideBase || SASPAY_API_BASE;
  const mode = apiKey.startsWith('sk_test_') ? 'test' : 'live';
  return { apiKey, baseUrl, mode };
}

function mapCurrencyToSasPay(currency: string): string {
  const upper = currency.trim().toUpperCase();
  if (!upper || upper === 'FCFA' || upper === 'CFA' || upper === 'F CFA') {
    return 'XOF';
  }
  if (upper === 'XOF' || upper === 'XAF' || upper === 'USD' || upper === 'EUR') {
    return upper;
  }
  return 'XOF';
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function extractSasPayError(
  payload: unknown,
  httpStatus: number
): { message: string; code?: string; clientStatus: number } {
  let message = '';
  let code: string | undefined;

  if (payload && typeof payload === 'object') {
    const p = payload as Record<string, unknown>;
    if (p.error && typeof p.error === 'object') {
      const errObj = p.error as Record<string, unknown>;
      if (typeof errObj.message === 'string') message = errObj.message;
      if (typeof errObj.code === 'string') code = errObj.code;
    } else if (typeof p.error === 'string') {
      message = p.error;
    } else if (typeof p.message === 'string') {
      message = p.message;
    } else if (typeof p.detail === 'string') {
      message = p.detail;
    } else {
      // Field validation map: {"champ": ["message"]}
      const entries = Object.entries(p)
        .filter(([k]) => k !== 'success' && k !== 'code')
        .map(([field, val]) => {
          if (Array.isArray(val) && val.length > 0) {
            return `${field}: ${String(val[0])}`;
          }
          if (typeof val === 'string') return `${field}: ${val}`;
          return '';
        })
        .filter(Boolean);
      if (entries.length > 0) {
        message = entries.join(' · ');
      }
    }
  }

  switch (httpStatus) {
    case 400:
      return {
        message: message || 'Requête SasPay invalide (vérifiez vos informations).',
        code,
        clientStatus: 400,
      };
    case 401:
      return {
        message:
          'Clé API SasPay absente, invalide ou expirée côté serveur (vérifiez SASPAY_API_KEY).',
        code: code || 'unauthorized',
        clientStatus: 502,
      };
    case 403:
      return {
        message:
          code === 'ip_not_whitelisted'
            ? 'IP du serveur non autorisée sur SasPay.'
            : message || 'Compte ou ressource SasPay non autorisé.',
        code: code || 'forbidden',
        clientStatus: 403,
      };
    case 404:
      return {
        message: message || 'Ressource SasPay introuvable.',
        code,
        clientStatus: 404,
      };
    case 409:
      return {
        message: message || 'Conflit d’état ou d’idempotence SasPay.',
        code,
        clientStatus: 409,
      };
    case 410:
      return {
        message: message || 'Session de paiement SasPay expirée.',
        code,
        clientStatus: 410,
      };
    case 422:
      return {
        message: message || 'Opération refusée par SasPay en l’état.',
        code,
        clientStatus: 422,
      };
    case 429:
      return {
        message:
          'Limite de requêtes SasPay atteinte. Patientez quelques instants avant de réessayer.',
        code: code || 'rate_limited',
        clientStatus: 429,
      };
    default:
      return {
        message: message || 'Impossible de contacter SasPay pour le moment.',
        code,
        clientStatus: 502,
      };
  }
}

function verifySasPayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string,
  timestampHeader: string,
  secret: string
): boolean {
  const tsStr = timestampHeader.trim();
  const sigStr = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
  if (!tsStr || !sigStr || !rawBody.length) return false;

  const rawTs = Number(tsStr);
  if (!Number.isFinite(rawTs)) return false;
  const tsSeconds = rawTs > 1e12 ? rawTs / 1000 : rawTs;
  const nowSeconds = Date.now() / 1000;
  if (Math.abs(nowSeconds - tsSeconds) > 300) {
    return false;
  }

  if (!/^[a-f0-9]{64}$/.test(sigStr)) return false;
  const providedBuf = Buffer.from(sigStr, 'hex');

  // Official SasPay spec: HMAC-SHA256(secret, `${timestamp}.${rawBody}`)
  const signedPayload = Buffer.concat([
    Buffer.from(`${tsStr}.`, 'utf8'),
    rawBody,
  ]);
  const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest();

  return (
    expected.length === providedBuf.length &&
    crypto.timingSafeEqual(expected, providedBuf)
  );
}

interface SasPayVerificationResult {
  state: 'success' | 'pending' | 'failed';
  paymentId?: string;
  charged?: string;
  netAmount?: string;
  currency?: string;
}

async function verifySasPayPaymentById(
  paymentId: string
): Promise<SasPayVerificationResult> {
  const cfg = getSasPayConfig();
  if (!cfg || !paymentId) return { state: 'pending' };
  try {
    const res = await fetch(
      `${cfg.baseUrl}/payments/${encodeURIComponent(paymentId)}/verify/`,
      {
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!res.ok) return { state: 'pending' };
    const json = (await res.json()) as {
      status?: string;
      net_amount?: string | number;
      charged?: string | number;
      currency?: string;
      data?: {
        id?: string;
        status?: string;
        net_amount?: string | number;
        charged?: string | number;
        currency?: string;
      };
    };
    const obj = json.data ?? json;
    const status = String(obj.status ?? '').toUpperCase();
    const charged =
      obj.charged !== undefined ? String(obj.charged) : undefined;
    const netAmount =
      obj.net_amount !== undefined ? String(obj.net_amount) : undefined;
    const currency =
      typeof obj.currency === 'string' ? obj.currency : undefined;

    if (status === 'SUCCESS') {
      return {
        state: 'success',
        paymentId,
        charged,
        netAmount,
        currency,
      };
    }
    if (status === 'FAILED' || status === 'CANCELLED' || status === 'EXPIRED') {
      return { state: 'failed', paymentId };
    }
    return { state: 'pending', paymentId };
  } catch {
    return { state: 'pending', paymentId };
  }
}

async function verifySasPayCheckoutSession(
  sessionId: string
): Promise<SasPayVerificationResult> {
  const cfg = getSasPayConfig();
  if (!cfg || !sessionId) return { state: 'pending' };
  try {
    const res = await fetch(
      `${cfg.baseUrl}/checkout-sessions/${encodeURIComponent(sessionId)}/status/`,
      {
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (res.status === 404 || res.status === 410) {
      return { state: 'failed' };
    }
    if (!res.ok) return { state: 'pending' };

    const json = (await res.json()) as {
      status?: string;
      payment_id?: string;
      charged?: string | number;
      net_amount?: string | number;
      currency?: string;
      transaction?: {
        id?: string;
        status?: string;
        charged?: string | number;
        net_amount?: string | number;
        currency?: string;
      } | null;
      payment?: {
        id?: string;
        status?: string;
        charged?: string | number;
        net_amount?: string | number;
        currency?: string;
      } | null;
      data?: {
        status?: string;
        payment_id?: string;
        charged?: string | number;
        net_amount?: string | number;
        currency?: string;
        transaction?: {
          id?: string;
          status?: string;
          charged?: string | number;
          net_amount?: string | number;
          currency?: string;
        } | null;
        payment?: {
          id?: string;
          status?: string;
          charged?: string | number;
          net_amount?: string | number;
          currency?: string;
        } | null;
      };
    };

    const obj = json.data ?? json;
    const paymentId = String(
      obj.payment_id || obj.payment?.id || obj.transaction?.id || ''
    ).trim();

    if (paymentId) {
      const paymentCheck = await verifySasPayPaymentById(paymentId);
      if (paymentCheck.state !== 'pending') {
        return paymentCheck;
      }
    }

    const sessionStatus = String(obj.status ?? '').toUpperCase();
    const txStatus = String(obj.transaction?.status ?? '').toUpperCase();
    const payStatus = String(obj.payment?.status ?? '').toUpperCase();

    if (
      sessionStatus === 'FAILED' ||
      sessionStatus === 'CANCELLED' ||
      sessionStatus === 'EXPIRED' ||
      txStatus === 'FAILED' ||
      payStatus === 'FAILED'
    ) {
      return { state: 'failed', paymentId: paymentId || undefined };
    }

    // Strict SasPay rule: ONLY SUCCESS authorizes delivery
    if (
      sessionStatus === 'SUCCESS' ||
      txStatus === 'SUCCESS' ||
      payStatus === 'SUCCESS'
    ) {
      const chargedRaw =
        obj.transaction?.charged ?? obj.payment?.charged ?? obj.charged;
      const netRaw =
        obj.transaction?.net_amount ?? obj.payment?.net_amount ?? obj.net_amount;
      return {
        state: 'success',
        paymentId: paymentId || undefined,
        charged: chargedRaw !== undefined ? String(chargedRaw) : undefined,
        netAmount: netRaw !== undefined ? String(netRaw) : undefined,
        currency:
          obj.transaction?.currency ||
          obj.payment?.currency ||
          obj.currency ||
          undefined,
      };
    }

    return { state: 'pending', paymentId: paymentId || undefined };
  } catch {
    return { state: 'pending' };
  }
}

function sanitizePublicProfile(
  profile: LinkPageData,
  isOwner: boolean
): LinkPageData {
  if (isOwner) return profile;
  return {
    ...profile,
    items: profile.items.map((item) => {
      if (item.kind !== 'formation') return item;
      const hasAccessLink = Boolean(
        normalizeUrl(item.accessUrl) || normalizeUrl(item.url)
      );
      return {
        ...item,
        url: '',
        accessUrl: undefined,
        accessMessage: undefined,
        hasAccessLink,
      };
    }),
  };
}

function approvePaymentAndIssueCode(
  state: StoredState,
  paymentId: string,
  accounting?: {
    saspayPaymentId?: string;
    charged?: string;
    netAmount?: string;
  }
): {
  codeEntry?: StoredAiAccessCode;
  rawCode: string | null;
  expiresAtIso?: string;
} | null {
  const payment = state.paymentRequests.find((p) => p.id === paymentId);
  if (!payment) return null;

  if (payment.kind === 'formation') {
    const createdAt = payment.approvedAt || new Date().toISOString();
    if (payment.status !== 'approved') {
      const nextPayments = state.paymentRequests.map((p) =>
        p.id === payment.id
          ? {
              ...p,
              status: 'approved' as const,
              approvedAt: createdAt,
              saspayPaymentId: accounting?.saspayPaymentId || p.saspayPaymentId,
              charged: accounting?.charged || p.charged,
              netAmount: accounting?.netAmount || p.netAmount,
            }
          : p
      );
      writeState({
        profile: state.profile,
        adminHash: state.adminHash,
        aiAccessCodes: state.aiAccessCodes,
        paymentRequests: nextPayments,
      });
    }
    return { rawCode: null };
  }

  if (payment.status === 'approved' && payment.codeId) {
    const existing = state.aiAccessCodes.find((c) => c.id === payment.codeId);
    if (existing) {
      return {
        codeEntry: existing,
        rawCode: unsealAccessCode(payment.sealedCode),
        expiresAtIso: new Date(existing.expiresAt).toISOString(),
      };
    }
  }

  const rawCode = generateReadableAccessCode();
  const codeHash = hashAccessCode(normalizeAccessCode(rawCode));
  const createdAt = new Date().toISOString();
  const expiresAt = Date.now() + payment.durationDays * 24 * 60 * 60 * 1000;
  const sealedCode = sealAccessCode(rawCode);

  const codeEntry: StoredAiAccessCode = {
    id: crypto.randomUUID(),
    codeHash,
    codeHint: `${rawCode.slice(0, 5)}••••`,
    label: payment.contact,
    planLabel: payment.planLabel,
    createdAt,
    expiresAt,
    revoked: false,
  };

  const nextPayments = state.paymentRequests.map((p) =>
    p.id === payment.id
      ? {
          ...p,
          status: 'approved' as const,
          approvedAt: createdAt,
          codeId: codeEntry.id,
          expiresAt,
          sealedCode,
          saspayPaymentId: accounting?.saspayPaymentId || p.saspayPaymentId,
          charged: accounting?.charged || p.charged,
          netAmount: accounting?.netAmount || p.netAmount,
        }
      : p
  );

  writeState({
    profile: state.profile,
    adminHash: state.adminHash,
    aiAccessCodes: [codeEntry, ...state.aiAccessCodes].slice(0, 200),
    paymentRequests: nextPayments,
  });

  return {
    codeEntry,
    rawCode,
    expiresAtIso: new Date(codeEntry.expiresAt).toISOString(),
  };
}

async function startServer() {
  const app = express();
  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  app.get('/api/site', (req, res) => {
    const state = readState();
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    const adminConfigured = Boolean(envPasscode || state.adminHash);
    const saspayConfigured = Boolean(getSasPayConfig());
    const access = isAuthorizedForAi(req, state);
    const owner = isAuthorizedOwner(req);
    res.json({
      profile: sanitizePublicProfile(state.profile, owner),
      adminConfigured,
      saspayConfigured,
      accessGranted: access.authorized,
      accessMode: access.mode,
    });
  });

  let marketWatchCache: {
    updatedAt: string;
    ts: number;
    quotes: Array<{
      symbol: string;
      market: 'crypto' | 'forex' | 'p2p';
      price: string;
      change24h?: string;
      source: string;
    }>;
  } | null = null;

  app.get('/api/market-watch', async (_req, res) => {
    if (marketWatchCache && Date.now() - marketWatchCache.ts < 30000) {
      res.json({
        updatedAt: marketWatchCache.updatedAt,
        quotes: marketWatchCache.quotes,
      });
      return;
    }

    const targets: Array<{
      asset: string;
      market: 'crypto' | 'forex' | 'p2p';
      displaySymbol: string;
    }> = [
      { asset: 'EUR/USD', market: 'forex', displaySymbol: 'EUR/USD' },
      { asset: 'GBP/USD', market: 'forex', displaySymbol: 'GBP/USD' },
      { asset: 'BTC/USDT', market: 'crypto', displaySymbol: 'BTC/USDT' },
      { asset: 'ETH/USDT', market: 'crypto', displaySymbol: 'ETH/USDT' },
      { asset: 'SOL/USDT', market: 'crypto', displaySymbol: 'SOL/USDT' },
      { asset: 'USDT/FCFA', market: 'p2p', displaySymbol: 'USDT/XOF' },
    ];

    const settled = await Promise.all(
      targets.map(async (t) => {
        const q = await fetchLiveQuote(t.asset, t.market);
        return {
          symbol: t.displaySymbol,
          market: t.market,
          price: q?.price ?? '—',
          change24h: q?.change24h,
          source: q?.source ?? 'Indisponible',
        };
      })
    );

    const updatedAt = new Date().toISOString();
    marketWatchCache = {
      updatedAt,
      ts: Date.now(),
      quotes: settled,
    };

    res.json({ updatedAt, quotes: settled });
  });

  app.get('/api/subscriber/session', (req, res) => {
    const state = readState();
    if (state.profile.aiSubscriptionRequired === false) {
      res.json({ active: true, mode: 'open' });
      return;
    }
    const payload = verifyTokenPayload(req);
    if (!payload) {
      res.status(401).json({
        active: false,
        error: 'Session expirée ou inactive. Reconnectez-vous avec votre abonnement.',
      });
      return;
    }
    if (payload.role === 'owner') {
      res.json({ active: true, mode: 'owner' });
      return;
    }
    if (payload.role === 'subscriber' && typeof payload.codeId === 'string') {
      const match = state.aiAccessCodes.find((c) => c.id === payload.codeId);
      if (match && !match.revoked && match.expiresAt > Date.now()) {
        res.json({
          active: true,
          mode: 'subscriber',
          planLabel: match.planLabel,
          expiresAt: new Date(match.expiresAt).toISOString(),
        });
        return;
      }
    }
    res.status(401).json({
      active: false,
      error: 'Votre abonnement est arrivé à expiration ou a été révoqué.',
    });
  });

  app.get('/api/admin/status', (req, res) => {
    const state = readState();
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    const configured = Boolean(envPasscode || state.adminHash);
    const authenticated = isAuthorizedOwner(req);
    res.json({ configured, authenticated });
  });

  app.post('/api/admin/setup', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    const state = readState();

    if (envPasscode || state.adminHash) {
      res.status(403).json({
        error:
          'Un mot de passe propriétaire est déjà configuré. Connectez-vous pour modifier le site.',
      });
      return;
    }

    const password = String(
      (req.body as { password?: unknown })?.password ?? ''
    ).trim();
    if (password.length < 6) {
      res.status(400).json({
        error: 'Choisissez un mot de passe d’au moins 6 caractères.',
      });
      return;
    }

    const adminHash = hashPassword(password);
    writeState({
      profile: state.profile,
      adminHash,
      aiAccessCodes: state.aiAccessCodes,
      paymentRequests: state.paymentRequests,
    });
    res.json({ token: issueAdminToken() });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({
        error: 'Trop de tentatives. Réessayez dans quelques minutes.',
      });
      return;
    }

    const password = String(
      (req.body as { password?: unknown })?.password ?? ''
    ).trim();
    if (!password) {
      res.status(400).json({ error: 'Veuillez entrer votre mot de passe.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE ?? '').trim();
    const state = readState();

    const valid = envPasscode
      ? verifyEnvPasscode(password, envPasscode)
      : state.adminHash
        ? verifyPasswordHash(password, state.adminHash)
        : false;

    if (!valid) {
      res.status(401).json({ error: 'Mot de passe incorrect.' });
      return;
    }

    loginAttempts.delete(ip);
    res.json({ token: issueAdminToken() });
  });

  app.put('/api/site', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({
        error: 'Accès refusé : seul le propriétaire connecté peut modifier le site.',
      });
      return;
    }

    const body = req.body as { profile?: Partial<LinkPageData> };
    if (!body?.profile || typeof body.profile !== 'object') {
      res.status(400).json({ error: 'Données de profil invalides.' });
      return;
    }

    const state = readState();
    const sanitized = sanitizeProfile(body.profile);
    writeState({
      profile: sanitized,
      adminHash: state.adminHash,
      aiAccessCodes: state.aiAccessCodes,
      paymentRequests: state.paymentRequests,
    });
    res.json({ profile: sanitized });
  });

  app.post('/api/site/reset', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({
        error: 'Accès refusé : seul le propriétaire connecté peut réinitialiser le site.',
      });
      return;
    }

    const state = readState();
    writeState({
      profile: DEFAULT_PROFILE,
      adminHash: state.adminHash,
      aiAccessCodes: state.aiAccessCodes,
      paymentRequests: state.paymentRequests,
    });
    res.json({ profile: DEFAULT_PROFILE });
  });

  app.get('/api/admin/ai-codes', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }
    const state = readState();
    const codes = state.aiAccessCodes.map((c) => ({
      id: c.id,
      codeHint: c.codeHint,
      label: c.label,
      planLabel: c.planLabel,
      createdAt: c.createdAt,
      expiresAt: new Date(c.expiresAt).toISOString(),
      revoked: c.revoked,
      expired: c.expiresAt <= Date.now(),
    }));
    res.json({ codes });
  });

  app.post('/api/admin/ai-codes', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }
    const body = req.body as {
      durationDays?: unknown;
      planLabel?: unknown;
      label?: unknown;
    };
    const rawDays = Number(body?.durationDays);
    const durationDays =
      Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 366
        ? Math.round(rawDays)
        : 7;
    const planLabel =
      typeof body?.planLabel === 'string' && body.planLabel.trim()
        ? body.planLabel.trim().slice(0, 60)
        : `${durationDays} jours`;
    const label =
      typeof body?.label === 'string' ? body.label.trim().slice(0, 80) : '';

    const rawCode = generateReadableAccessCode();
    const normalized = normalizeAccessCode(rawCode);
    const codeHash = hashAccessCode(normalized);
    const createdAt = new Date().toISOString();
    const expiresAt = Date.now() + durationDays * 24 * 60 * 60 * 1000;

    const entry: StoredAiAccessCode = {
      id: crypto.randomUUID(),
      codeHash,
      codeHint: `${rawCode.slice(0, 5)}••••`,
      label,
      planLabel,
      createdAt,
      expiresAt,
      revoked: false,
    };

    const state = readState();
    const nextCodes = [entry, ...state.aiAccessCodes].slice(0, 200);
    writeState({
      profile: state.profile,
      adminHash: state.adminHash,
      aiAccessCodes: nextCodes,
      paymentRequests: state.paymentRequests,
    });

    res.json({
      code: rawCode,
      item: {
        id: entry.id,
        codeHint: entry.codeHint,
        label: entry.label,
        planLabel: entry.planLabel,
        createdAt: entry.createdAt,
        expiresAt: new Date(entry.expiresAt).toISOString(),
        revoked: entry.revoked,
        expired: false,
      },
    });
  });

  app.delete('/api/admin/ai-codes/:id', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }
    const targetId = String(req.params.id || '').trim();
    const state = readState();
    const nextCodes = state.aiAccessCodes.filter((c) => c.id !== targetId);
    writeState({
      profile: state.profile,
      adminHash: state.adminHash,
      aiAccessCodes: nextCodes,
      paymentRequests: state.paymentRequests,
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/saspay/check', async (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }

    const cfg = getSasPayConfig();
    const webhookConfigured = Boolean((process.env.SASPAY_WEBHOOK_SECRET ?? '').trim());
    const appUrl = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
    const baseUrl = cfg?.baseUrl || SASPAY_API_BASE;

    let countriesOk = false;
    let countriesCount = 0;
    try {
      const cRes = await fetch(`${baseUrl}/countries/`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (cRes.ok) {
        countriesOk = true;
        const cJson = (await cRes.json()) as { data?: unknown[] } | unknown[];
        const list = Array.isArray(cJson)
          ? cJson
          : Array.isArray((cJson as { data?: unknown[] }).data)
            ? (cJson as { data: unknown[] }).data
            : [];
        countriesCount = list.length;
      }
    } catch {
      countriesOk = false;
    }

    let ratesOk = false;
    let ratesError: string | null = null;
    let networksCount = 0;
    if (cfg) {
      try {
        const rRes = await fetch(`${cfg.baseUrl}/pricing/my-rates/`, {
          headers: {
            Authorization: `Bearer ${cfg.apiKey}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(5000),
        });
        const rJson = (await rRes.json().catch(() => ({}))) as
          | { data?: unknown[] }
          | unknown[];
        if (rRes.ok) {
          ratesOk = true;
          const list = Array.isArray(rJson)
            ? rJson
            : Array.isArray((rJson as { data?: unknown[] }).data)
              ? (rJson as { data: unknown[] }).data
              : [];
          networksCount = list.length;
        } else {
          ratesError = extractSasPayError(rJson, rRes.status).message;
        }
      } catch {
        ratesError = 'Connexion impossible à /pricing/my-rates/.';
      }
    }

    res.json({
      apiKeyConfigured: Boolean(cfg),
      mode: cfg?.mode ?? null,
      webhookConfigured,
      appUrlConfigured: Boolean(appUrl),
      countriesOk,
      countriesCount,
      ratesOk,
      networksCount,
      ratesError,
    });
  });

  app.post('/api/saspay/checkout', async (req, res) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(`pay:${ip}`)) {
      res.status(429).json({
        error: 'Trop de demandes. Réessayez dans quelques minutes.',
      });
      return;
    }

    const cfg = getSasPayConfig();
    if (!cfg) {
      res.status(503).json({
        configured: false,
        error:
          'SasPay n’est pas encore configuré côté serveur (ajoutez SASPAY_API_KEY dans Settings > Secrets).',
      });
      return;
    }

    const body = req.body as {
      planId?: unknown;
      formationId?: unknown;
      customerName?: unknown;
      customerEmail?: unknown;
    };
    const planId = String(body?.planId ?? '').trim();
    const formationId = String(body?.formationId ?? '').trim();
    const customerName = String(body?.customerName ?? '')
      .trim()
      .slice(0, 80);
    const customerEmail = String(body?.customerEmail ?? '')
      .trim()
      .slice(0, 120);

    if (customerName.length < 2) {
      res.status(400).json({
        error: 'Veuillez indiquer votre nom complet pour le paiement SasPay.',
      });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) {
      res.status(400).json({
        error: 'Veuillez indiquer une adresse email valide pour le paiement SasPay.',
      });
      return;
    }

    const state = readState();
    let paymentKind: 'subscription' | 'formation' = 'subscription';
    let itemId = '';
    let itemLabel = '';
    let itemPrice = 0;
    let itemCurrency = 'FCFA';
    let durationDays = 7;
    let description = '';

    if (formationId) {
      const matchedFormation = state.profile.items.find(
        (i): i is Extract<PageItem, { kind: 'formation' }> =>
          i.kind === 'formation' && i.id === formationId
      );
      if (!matchedFormation) {
        res.status(400).json({ error: 'Formation introuvable.' });
        return;
      }
      if (
        typeof matchedFormation.price !== 'number' ||
        !Number.isFinite(matchedFormation.price) ||
        matchedFormation.price <= 0
      ) {
        res.status(400).json({
          error: 'Le tarif de cette formation n’est pas encore défini.',
        });
        return;
      }
      paymentKind = 'formation';
      itemId = matchedFormation.id;
      itemLabel = matchedFormation.title.slice(0, 60);
      itemPrice = matchedFormation.price;
      itemCurrency = matchedFormation.currency?.trim() || 'FCFA';
      description = `Formation ${state.profile.brandName || 'FXJET'} — ${matchedFormation.title}`;
    } else {
      const matchedPlan = (state.profile.plans ?? []).find((p) => p.id === planId);
      if (!matchedPlan) {
        res.status(400).json({ error: 'Formule d’abonnement introuvable.' });
        return;
      }
      paymentKind = 'subscription';
      itemId = matchedPlan.id;
      itemLabel = matchedPlan.duration;
      itemPrice = matchedPlan.price;
      itemCurrency = matchedPlan.currency;
      durationDays = resolveDurationDaysFromPlan(matchedPlan.duration);
      description = `Abonnement IA ${state.profile.brandName || 'FXJET'} — ${matchedPlan.duration}`;
    }

    const requestId = crypto.randomUUID();
    const claimSecret = crypto.randomBytes(24).toString('hex');
    const claimHash = hashAccessCode(claimSecret);
    const saspayCurrency = mapCurrencyToSasPay(itemCurrency);

    const rawAppUrl = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '');
    const reqOrigin =
      rawAppUrl ||
      (req.headers.origin && /^https?:\/\//i.test(req.headers.origin)
        ? req.headers.origin.replace(/\/+$/, '')
        : `${req.protocol}://${req.get('host') || 'localhost:3000'}`);
    const returnUrl = `${reqOrigin}/?saspay_request=${encodeURIComponent(requestId)}`;

    try {
      const saspayPayload: Record<string, unknown> = {
        amount: itemPrice.toFixed(2),
        currency: saspayCurrency,
        description,
        customer_email: customerEmail,
        customer_name: customerName,
        return_url: returnUrl,
        metadata: {
          fxjet_request_id: requestId,
          kind: paymentKind,
          ...(paymentKind === 'formation'
            ? { formation_id: itemId }
            : { plan_id: itemId, duration_days: durationDays }),
        },
      };

      const apiRes = await fetch(`${cfg.baseUrl}/checkout-sessions/`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(saspayPayload),
        signal: AbortSignal.timeout(10000),
      });

      const apiJson = (await apiRes.json().catch(() => ({}))) as {
        success?: boolean;
        id?: string;
        slug?: string;
        checkout_url?: string;
        data?: {
          id?: string;
          slug?: string;
          checkout_url?: string;
        };
      };

      const sessionObj = apiJson.data ?? apiJson;
      const checkoutUrl = normalizeUrl(sessionObj.checkout_url);
      const saspaySessionId =
        typeof sessionObj.id === 'string' ? sessionObj.id : '';

      if (!apiRes.ok || !checkoutUrl || !saspaySessionId) {
        const parsedErr = extractSasPayError(apiJson, apiRes.status);
        res.status(parsedErr.clientStatus).json({
          configured: true,
          code: parsedErr.code,
          error: parsedErr.message,
        });
        return;
      }

      const requestEntry: StoredPaymentRequest = {
        id: requestId,
        claimHash,
        kind: paymentKind,
        planId: paymentKind === 'subscription' ? itemId : '',
        planLabel: itemLabel,
        formationId: paymentKind === 'formation' ? itemId : undefined,
        formationTitle: paymentKind === 'formation' ? itemLabel : undefined,
        durationDays,
        amount: itemPrice,
        currency: itemCurrency,
        contact: `${customerName} (${customerEmail})`.slice(0, 80),
        reference: `SASPAY:${saspaySessionId}`,
        provider: 'saspay',
        saspaySessionId,
        checkoutUrl,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };

      writeState({
        profile: state.profile,
        adminHash: state.adminHash,
        aiAccessCodes: state.aiAccessCodes,
        paymentRequests: [requestEntry, ...state.paymentRequests].slice(0, 200),
      });

      const isHttps = req.secure || reqOrigin.startsWith('https://');
      const cookieAttrs = [
        `fxjet_pay_claim=${encodeURIComponent(`${requestId}:${claimSecret}`)}`,
        'Path=/api',
        'HttpOnly',
        'Max-Age=3600',
        isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax',
      ].join('; ');
      res.setHeader('Set-Cookie', cookieAttrs);

      res.json({
        configured: true,
        kind: paymentKind,
        requestId,
        claimSecret,
        checkoutUrl,
        planLabel: requestEntry.planLabel,
        amount: requestEntry.amount,
        currency: requestEntry.currency,
      });
    } catch {
      res.status(502).json({
        configured: true,
        error: 'Erreur de connexion au service SasPay. Réessayez dans un instant.',
      });
    }
  });

  app.post('/api/saspay/checkout/:id/cancel', async (req, res) => {
    const requestId = String(req.params.id || '').trim();
    const cookies = parseCookies(req.headers.cookie);
    const cookieVal = cookies.fxjet_pay_claim || '';
    const cookieSecret = cookieVal.startsWith(`${requestId}:`)
      ? cookieVal.slice(requestId.length + 1)
      : '';
    const claimSecret = String(
      (req.body as { claimSecret?: unknown })?.claimSecret || cookieSecret || ''
    ).trim();

    if (!requestId || !claimSecret) {
      res.status(400).json({ error: 'Requête invalide.' });
      return;
    }

    const state = readState();
    const payment = state.paymentRequests.find((p) => p.id === requestId);
    if (!payment) {
      res.status(404).json({ error: 'Session introuvable.' });
      return;
    }

    const candidate = Buffer.from(hashAccessCode(claimSecret), 'hex');
    const expected = Buffer.from(payment.claimHash, 'hex');
    if (
      candidate.length !== expected.length ||
      !crypto.timingSafeEqual(candidate, expected)
    ) {
      res.status(403).json({ error: 'Non autorisé.' });
      return;
    }

    if (payment.status === 'pending' && payment.saspaySessionId) {
      const cfg = getSasPayConfig();
      if (cfg) {
        try {
          await fetch(
            `${cfg.baseUrl}/checkout-sessions/${encodeURIComponent(payment.saspaySessionId)}/cancel/`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${cfg.apiKey}`,
                Accept: 'application/json',
              },
              signal: AbortSignal.timeout(5000),
            }
          );
        } catch {
          // Best-effort cancel upstream
        }
      }
      writeState({
        profile: state.profile,
        adminHash: state.adminHash,
        aiAccessCodes: state.aiAccessCodes,
        paymentRequests: state.paymentRequests.map((p) =>
          p.id === payment.id ? { ...p, status: 'rejected' as const } : p
        ),
      });
    }

    res.json({ ok: true });
  });

  app.post('/api/payments/:id/claim', async (req, res) => {
    const requestId = String(req.params.id || '').trim();
    const cookies = parseCookies(req.headers.cookie);
    const cookieVal = cookies.fxjet_pay_claim || '';
    const cookieSecret = cookieVal.startsWith(`${requestId}:`)
      ? cookieVal.slice(requestId.length + 1)
      : '';
    const claimSecret = String(
      (req.body as { claimSecret?: unknown })?.claimSecret || cookieSecret || ''
    ).trim();

    if (!requestId || !claimSecret) {
      res.status(400).json({ error: 'Demande de vérification invalide.' });
      return;
    }

    let state = readState();
    let payment = state.paymentRequests.find((p) => p.id === requestId);
    if (!payment) {
      res.status(404).json({ error: 'Demande de paiement introuvable.' });
      return;
    }

    const candidate = Buffer.from(hashAccessCode(claimSecret), 'hex');
    const expected = Buffer.from(payment.claimHash, 'hex');
    if (
      candidate.length !== expected.length ||
      !crypto.timingSafeEqual(candidate, expected)
    ) {
      res.status(403).json({ error: 'Jeton de vérification invalide.' });
      return;
    }

    // Active server-to-server check with SasPay if still pending (ONLY SUCCESS delivers access)
    const currentPaymentId = payment.id;
    if (payment.status === 'pending' && payment.saspaySessionId) {
      const verification = await verifySasPayCheckoutSession(
        payment.saspaySessionId
      );
      if (verification.state === 'success') {
        approvePaymentAndIssueCode(state, currentPaymentId, {
          saspayPaymentId: verification.paymentId,
          charged: verification.charged,
          netAmount: verification.netAmount,
        });
        state = readState();
        payment = state.paymentRequests.find((p) => p.id === requestId)!;
      } else if (verification.state === 'failed') {
        writeState({
          profile: state.profile,
          adminHash: state.adminHash,
          aiAccessCodes: state.aiAccessCodes,
          paymentRequests: state.paymentRequests.map((p) =>
            p.id === currentPaymentId ? { ...p, status: 'rejected' as const } : p
          ),
        });
        state = readState();
        payment = state.paymentRequests.find((p) => p.id === requestId)!;
      }
    }

    if (payment.status === 'pending') {
      res.json({ status: 'pending' });
      return;
    }

    if (payment.status === 'rejected') {
      res.json({
        status: 'rejected',
        error: 'Le paiement n’a pas abouti ou a été annulé.',
      });
      return;
    }

    if (payment.kind === 'formation') {
      const formationItem = state.profile.items.find(
        (i): i is Extract<PageItem, { kind: 'formation' }> =>
          i.kind === 'formation' && i.id === payment.formationId
      );
      const accessUrl =
        normalizeUrl(formationItem?.accessUrl) ||
        normalizeUrl(formationItem?.url) ||
        null;
      res.json({
        status: 'approved',
        kind: 'formation',
        formationId: payment.formationId,
        formationTitle: formationItem?.title || payment.formationTitle || payment.planLabel,
        accessUrl,
        accessMessage: formationItem?.accessMessage || null,
      });
      return;
    }

    const codeEntry = payment.codeId
      ? state.aiAccessCodes.find((c) => c.id === payment.codeId)
      : undefined;

    if (!codeEntry || codeEntry.revoked || codeEntry.expiresAt <= Date.now()) {
      res.status(403).json({
        status: 'expired',
        error: 'Cet abonnement est expiré ou a été désactivé.',
      });
      return;
    }

    res.json({
      status: 'approved',
      kind: 'subscription',
      token: issueSubscriberToken(codeEntry),
      planLabel: codeEntry.planLabel,
      expiresAt: new Date(codeEntry.expiresAt).toISOString(),
    });
  });

  app.get('/api/admin/payments', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }
    const state = readState();
    const payments = state.paymentRequests.map((p) => ({
      id: p.id,
      planLabel: p.planLabel,
      durationDays: p.durationDays,
      amount: p.amount,
      currency: p.currency,
      contact: p.contact,
      reference: p.reference,
      provider: p.provider ?? 'manual',
      charged: p.charged,
      netAmount: p.netAmount,
      status: p.status,
      createdAt: p.createdAt,
      approvedAt: p.approvedAt,
      expiresAt: p.expiresAt ? new Date(p.expiresAt).toISOString() : undefined,
    }));
    res.json({ payments });
  });

  app.post('/api/admin/payments/:id/approve', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }
    const targetId = String(req.params.id || '').trim();
    const state = readState();
    const payment = state.paymentRequests.find((p) => p.id === targetId);
    if (!payment) {
      res.status(404).json({ error: 'Paiement introuvable.' });
      return;
    }
    if (payment.status === 'approved') {
      res.status(400).json({ error: 'Ce paiement a déjà été validé.' });
      return;
    }

    const result = approvePaymentAndIssueCode(state, targetId);
    if (!result) {
      res.status(500).json({ error: 'Impossible de valider ce paiement.' });
      return;
    }

    res.json({
      code: result.rawCode,
      expiresAt: result.expiresAtIso,
    });
  });

  app.post('/api/admin/payments/:id/reject', (req, res) => {
    if (!isAuthorizedOwner(req)) {
      res.status(401).json({ error: 'Accès refusé.' });
      return;
    }
    const targetId = String(req.params.id || '').trim();
    const state = readState();
    const nextPayments = state.paymentRequests.map((p) =>
      p.id === targetId ? { ...p, status: 'rejected' as const } : p
    );
    writeState({
      profile: state.profile,
      adminHash: state.adminHash,
      aiAccessCodes: state.aiAccessCodes,
      paymentRequests: nextPayments,
    });
    res.json({ ok: true });
  });

  app.post('/api/webhooks/saspay', async (req, res) => {
    const secret = (process.env.SASPAY_WEBHOOK_SECRET ?? '').trim();
    if (!secret) {
      res.status(503).json({
        error: 'Secret webhook SasPay non configuré (SASPAY_WEBHOOK_SECRET manquant).',
      });
      return;
    }

    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    const signature = String(req.headers['x-webhook-signature'] ?? '');
    const timestamp = String(req.headers['x-webhook-timestamp'] ?? '');
    const headerEvent = String(req.headers['x-webhook-event'] ?? '');

    if (
      !rawBody ||
      !verifySasPayWebhookSignature(rawBody, signature, timestamp, secret)
    ) {
      res.status(401).json({ error: 'Signature ou horodatage SasPay invalide.' });
      return;
    }

    const body = req.body as {
      event?: string;
      data?: {
        id?: string;
        status?: string;
        charged?: string | number;
        net_amount?: string | number;
        checkout_session_id?: string;
        metadata?: { fxjet_request_id?: string };
      };
    };

    const eventName = String(body?.event || headerEvent || '').toLowerCase().trim();
    if (eventName === 'webhook.test') {
      res.json({ ok: true, event: 'webhook.test' });
      return;
    }

    const state = readState();
    const reqId = String(body?.data?.metadata?.fxjet_request_id ?? '').trim();
    const sessionId = String(body?.data?.checkout_session_id || '').trim();
    const txOrDataId = String(body?.data?.id || '').trim();

    const payment = state.paymentRequests.find(
      (p) =>
        (reqId && p.id === reqId) ||
        (sessionId && p.saspaySessionId === sessionId) ||
        (txOrDataId &&
          (p.saspaySessionId === txOrDataId || p.saspayPaymentId === txOrDataId))
    );

    if (
      eventName === 'transaction.failed' ||
      eventName === 'transaction.cancelled'
    ) {
      if (payment && payment.status === 'pending') {
        writeState({
          profile: state.profile,
          adminHash: state.adminHash,
          aiAccessCodes: state.aiAccessCodes,
          paymentRequests: state.paymentRequests.map((p) =>
            p.id === payment.id ? { ...p, status: 'rejected' as const } : p
          ),
        });
      }
      res.json({ ok: true, rejected: true });
      return;
    }

    const dataStatus = String(body?.data?.status ?? '').toUpperCase();
    if (eventName !== 'transaction.success') {
      res.json({ ok: true, ignored: true });
      return;
    }

    if (dataStatus && dataStatus !== 'SUCCESS') {
      res.json({ ok: true, ignored: true });
      return;
    }

    if (!payment) {
      res.json({ ok: true, unmatched: true });
      return;
    }

    // If SASPAY_API_KEY is configured and we have a transaction ID, double-verify against SasPay API
    if (txOrDataId && getSasPayConfig()) {
      const verified = await verifySasPayPaymentById(txOrDataId);
      if (verified.state === 'failed') {
        if (payment.status === 'pending') {
          writeState({
            profile: state.profile,
            adminHash: state.adminHash,
            aiAccessCodes: state.aiAccessCodes,
            paymentRequests: state.paymentRequests.map((p) =>
              p.id === payment.id ? { ...p, status: 'rejected' as const } : p
            ),
          });
        }
        res.json({ ok: true, rejected: true });
        return;
      }
      if (verified.state !== 'success') {
        res.json({ ok: true, pending: true });
        return;
      }
    }

    const result = approvePaymentAndIssueCode(state, payment.id, {
      saspayPaymentId: txOrDataId || undefined,
      charged:
        body?.data?.charged !== undefined ? String(body.data.charged) : undefined,
      netAmount:
        body?.data?.net_amount !== undefined
          ? String(body.data.net_amount)
          : undefined,
    });
    if (!result) {
      res.status(500).json({ error: 'Erreur lors de l’activation.' });
      return;
    }

    res.json({
      ok: true,
      requestId: payment.id,
      kind: payment.kind ?? 'subscription',
      expiresAt: result.expiresAtIso,
    });
  });

  app.post('/api/webhooks/payment', (req, res) => {
    const secret = (process.env.PAYMENT_WEBHOOK_SECRET ?? '').trim();
    if (!secret) {
      res.status(503).json({
        error: 'Webhook de paiement non configuré (PAYMENT_WEBHOOK_SECRET manquant).',
      });
      return;
    }
    const provided = String(req.headers['x-webhook-secret'] ?? '').trim();
    if (!provided || !verifyEnvPasscode(provided, secret)) {
      res.status(401).json({ error: 'Signature webhook invalide.' });
      return;
    }

    const body = req.body as {
      requestId?: unknown;
      reference?: unknown;
      status?: unknown;
    };
    if (body?.status !== 'paid' && body?.status !== 'approved') {
      res.json({ ok: true, ignored: true });
      return;
    }

    const requestId = String(body?.requestId ?? '').trim();
    const reference = String(body?.reference ?? '').trim();
    const state = readState();
    const payment = state.paymentRequests.find(
      (p) =>
        p.status === 'pending' &&
        ((requestId && p.id === requestId) ||
          (reference && p.reference.toLowerCase() === reference.toLowerCase()))
    );
    if (!payment) {
      res.status(404).json({ error: 'Paiement en attente correspondant introuvable.' });
      return;
    }

    const result = approvePaymentAndIssueCode(state, payment.id);
    if (!result) {
      res.status(500).json({ error: 'Impossible de valider ce paiement.' });
      return;
    }

    res.json({
      ok: true,
      requestId: payment.id,
      expiresAt: result.expiresAtIso,
    });
  });

  app.post('/api/ai-access/verify', (req, res) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(`ai:${ip}`)) {
      res.status(429).json({
        error: 'Trop de tentatives. Réessayez dans quelques minutes.',
      });
      return;
    }

    const rawCode = String(
      (req.body as { code?: unknown })?.code ?? ''
    ).trim();
    const normalized = normalizeAccessCode(rawCode);
    if (normalized.length < 6) {
      res.status(400).json({ error: 'Veuillez entrer un code d’accès IA valide.' });
      return;
    }

    const candidateBuf = Buffer.from(hashAccessCode(normalized), 'hex');
    const state = readState();
    const matched = state.aiAccessCodes.find((c) => {
      try {
        const expectedBuf = Buffer.from(c.codeHash, 'hex');
        return (
          candidateBuf.length === expectedBuf.length &&
          crypto.timingSafeEqual(candidateBuf, expectedBuf)
        );
      } catch {
        return false;
      }
    });

    if (!matched) {
      res.status(401).json({ error: 'Code d’accès IA introuvable ou incorrect.' });
      return;
    }
    if (matched.revoked) {
      res.status(403).json({ error: 'Ce code d’accès IA a été révoqué.' });
      return;
    }
    if (matched.expiresAt <= Date.now()) {
      res.status(403).json({
        error: 'Cet abonnement IA est expiré. Renouvelez votre formule ci-dessous.',
      });
      return;
    }

    loginAttempts.delete(`ai:${ip}`);
    res.json({
      token: issueSubscriberToken(matched),
      planLabel: matched.planLabel,
      expiresAt: new Date(matched.expiresAt).toISOString(),
    });
  });

  app.post('/api/analyze-market', async (req, res) => {
    const state = readState();
    const access = isAuthorizedForAi(req, state);
    if (!access.authorized) {
      res.status(401).json({
        error:
          'Abonnement IA requis : activez votre code d’accès ou choisissez un abonnement ci-dessous.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error:
          "Clé API Gemini manquante côté serveur. Configurez GEMINI_API_KEY dans les secrets de l'application.",
      });
      return;
    }

    const body = req.body as {
      asset?: string;
      market?: string;
      timeframe?: string;
      question?: string;
      imageDataUrl?: string;
    };

    const asset = (body.asset ?? '').trim();
    const market = (body.market ?? 'crypto').trim();
    const timeframe = (body.timeframe ?? 'Court terme (H4)').trim();
    const question = (body.question ?? '').trim();
    const imageDataUrl = (body.imageDataUrl ?? '').trim();

    if (!asset && !imageDataUrl) {
      res.status(400).json({
        error:
          'Veuillez indiquer un actif ou envoyer une capture d’écran du graphique.',
      });
      return;
    }

    let imagePart: { inlineData: { mimeType: string; data: string } } | null = null;
    if (imageDataUrl) {
      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (!match) {
        res.status(400).json({
          error: 'Format de capture invalide. Utilisez une image PNG, JPG ou WebP.',
        });
        return;
      }
      imagePart = {
        inlineData: {
          mimeType: match[1],
          data: match[2],
        },
      };
    }

    let liveQuote: LiveQuote | null = null;
    let candleResult: { interval: string; candles: CandleBar[] } | null = null;

    if (asset) {
      if (market === 'deriv') {
        const derivData = await fetchDerivData(asset, timeframe);
        if (derivData) {
          liveQuote = derivData.quote;
          candleResult = {
            interval: derivData.interval,
            candles: derivData.candles,
          };
        }
      } else {
        const [q, c] = await Promise.all([
          fetchLiveQuote(asset, market),
          fetchCandles(asset, market, timeframe),
        ]);
        liveQuote = q;
        candleResult = c;
      }
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const marketLabel =
      market === 'forex'
        ? 'Forex / Matières premières / Indices'
        : market === 'deriv'
          ? 'Indices Synthétiques Deriv (Volatility, Boom/Crash, Step Index, Jump)'
          : market === 'p2p'
            ? 'Marché P2P (USDT / F CFA)'
            : 'Cryptomonnaies (Spot / Futures)';

    const liveContext = liveQuote
      ? `Données de marché en direct (${liveQuote.source}) : Actif=${liveQuote.symbol}, Prix actuel=${liveQuote.price}${liveQuote.change24h ? `, Variation 24h=${liveQuote.change24h}` : ''}${liveQuote.high24h ? `, Plus haut 24h=${liveQuote.high24h}` : ''}${liveQuote.low24h ? `, Plus bas 24h=${liveQuote.low24h}` : ''}.`
      : imagePart
        ? 'Base ton analyse prioritairement sur les prix, bougies, supports, résistances, tendances et indicateurs visibles sur la capture d’écran fournie.'
        : market === 'deriv'
          ? "Indice synthétique Deriv sélectionné : analyse sa dynamique spécifique (volatilité, zones d'ordre, liquidité, gestion des spikes sur Boom/Crash ou paliers Step Index), et donne des niveaux techniques structurés."
          : 'Aucune cotation directe disponible pour cet actif : base l’analyse sur les niveaux psychologiques récents et précise la méthode pour valider les zones sur le graphique.';

    const candleContext = candleResult
      ? (() => {
          const list = candleResult.candles;
          const recent = list.slice(-16);
          const minLow = Math.min(...list.map((c) => c.low));
          const maxHigh = Math.max(...list.map((c) => c.high));
          const lastClose = list[list.length - 1]?.close;
          const recentCompact = recent
            .map((c) => `[O:${c.open},H:${c.high},L:${c.low},C:${c.close}]`)
            .join(' ');
          return `Bougies réelles (${candleResult.interval}, 48 dernières bougies) : Plus bas 48b=${minLow}, Plus haut 48b=${maxHigh}, Dernier cours=${lastClose}. 16 dernières bougies : ${recentCompact}`;
        })()
      : '';

    const prompt = [
      `Analyse de marché demandée :`,
      `- Marché : ${marketLabel}`,
      asset ? `- Actif : ${asset}` : '- Actif : à lire directement sur la capture du graphique',
      `- Horizon : ${timeframe}`,
      imagePart
        ? '- Capture graphique jointe : analyse attentivement les chandeliers, la structure (supports/résistances, cassures, figures), les indicateurs visibles et les niveaux exacts de prix sur l’image. Renseigne aussi chartOverlay avec les positions verticales (0=haut, 100=bas de l’image) et la ligne de tendance pour tracer les zones directement sur la capture.'
        : '',
      `- ${liveContext}`,
      candleContext ? `- ${candleContext}` : '',
      question ? `- Question spécifique de l'utilisateur : ${question}` : '',
      `Fournis une analyse structurée avec numericLevels précis pour tracer les zones (entrée basse/haute, TP1, TP2, stop-loss, support, résistance) sur le graphique.`,
    ]
      .filter(Boolean)
      .join('\n');

    const analysisSchema = {
      type: Type.OBJECT,
      properties: {
        trend: {
          type: Type.STRING,
          description:
            'Tendance principale : exactement "Haussière", "Baissière" ou "Neutre".',
        },
        riskLevel: {
          type: Type.STRING,
          description: 'Niveau de risque : "Faible", "Modéré" ou "Élevé".',
        },
        summary: {
          type: Type.STRING,
          description:
            'Synthèse claire de la situation du marché en 2 à 3 phrases.',
        },
        entryZone: {
          type: Type.STRING,
          description:
            'Zone d’achat ou de prise de position (fourchette de prix ou repère clé).',
        },
        targets: {
          type: Type.STRING,
          description:
            'Objectifs de prise de profit (TP1 / TP2) ou marge cible en P2P.',
        },
        stopLoss: {
          type: Type.STRING,
          description:
            'Niveau d’invalidation / où s’arrêter (Stop-Loss).',
        },
        numericLevels: {
          type: Type.OBJECT,
          description:
            'Niveaux numériques exacts pour tracer la zone d’entrée, TP1, TP2, Stop-Loss, support et résistance sur le graphique en chandeliers.',
          properties: {
            entryLow: { type: Type.NUMBER },
            entryHigh: { type: Type.NUMBER },
            tp1: { type: Type.NUMBER },
            tp2: { type: Type.NUMBER },
            stopLoss: { type: Type.NUMBER },
            support: { type: Type.NUMBER },
            resistance: { type: Type.NUMBER },
          },
          required: ['entryLow', 'entryHigh', 'tp1', 'stopLoss'],
        },
        ...(imagePart
          ? {
              chartOverlay: {
                type: Type.OBJECT,
                description:
                  'Coordonnées normalisées en pourcentage (0 à 100) sur l’image envoyée pour tracer les zones directement par-dessus la capture.',
                properties: {
                  entryTopPct: { type: Type.NUMBER },
                  entryBottomPct: { type: Type.NUMBER },
                  tpPct: { type: Type.NUMBER },
                  slPct: { type: Type.NUMBER },
                  trendStartXPct: { type: Type.NUMBER },
                  trendStartYPct: { type: Type.NUMBER },
                  trendEndXPct: { type: Type.NUMBER },
                  trendEndYPct: { type: Type.NUMBER },
                },
                required: ['entryTopPct', 'entryBottomPct', 'tpPct', 'slPct'],
              },
            }
          : {}),
        keyPoints: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            '3 à 4 points clés techniques, fondamentaux ou de gestion du risque.',
        },
        actionPlan: {
          type: Type.STRING,
          description:
            'Plan d’action concret et prudent adapté à l’horizon choisi.',
        },
      },
      required: [
        'trend',
        'riskLevel',
        'summary',
        'entryZone',
        'targets',
        'stopLoss',
        'numericLevels',
        'keyPoints',
        'actionPlan',
      ],
    };

    const systemInstruction =
      "Tu es un analyste de marché senior spécialisé en Crypto, Forex, Indices Synthétiques Deriv (Volatility, Boom/Crash, Step Index, Jump) et arbitrage P2P en Afrique francophone. Réponds en français clair, direct et structuré. Ne donne jamais de promesse de gain garanti. Utilise les données en direct fournies quand elles existent pour calculer des zones réalistes cohérentes avec le prix actuel.";

    const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel }> = [
      { model: 'gemini-3.1-flash-lite' },
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite' },
    ];

    let lastError: unknown = null;

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      const started = Date.now();
      const timeoutMs = 14000;
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('503 Request timeout')), timeoutMs)
        );
        const contentsPayload = imagePart
          ? { parts: [imagePart, { text: prompt }] }
          : prompt;

        const response = await Promise.race([
          ai.models.generateContent({
            model: attempt.model,
            contents: contentsPayload,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: analysisSchema,
              ...(attempt.thinkingLevel
                ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } }
                : {}),
            },
          }),
          timeoutPromise,
        ]);

        const rawText = (response.text ?? '')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/^```\s*/i, '')
          .replace(/\s*```$/i, '');

        const analysis = JSON.parse(rawText);
        console.log(
          `[analyze-market] ${attempt.model} succeeded in ${Date.now() - started}ms`
        );

        res.json({
          asset,
          market,
          timeframe,
          liveQuote,
          candles: candleResult?.candles ?? [],
          candleInterval: candleResult?.interval ?? null,
          analysis,
          modelUsed: attempt.model,
          generatedAt: new Date().toISOString(),
        });
        return;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.error(
          `[analyze-market] ${attempt.model} failed in ${Date.now() - started}ms:`,
          msg
        );
        const isTransient =
          msg.includes('503') ||
          msg.includes('429') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('high demand') ||
          msg.includes('timeout') ||
          msg.includes('RESOURCE_EXHAUSTED');

        if (!isTransient) {
          break;
        }

        if (i < attempts.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
    }

    const rawMsg =
      lastError instanceof Error
        ? lastError.message
        : "Impossible de générer l'analyse IA pour le moment.";

    const friendlyError =
      rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')
        ? 'Le service IA connaît une forte affluence momentanée. Réessayez dans quelques secondes.'
        : rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')
          ? 'Clé API Gemini invalide ou non configurée. Vérifiez Settings > Secrets.'
          : rawMsg;

    res.status(502).json({ error: friendlyError });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
