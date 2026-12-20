import crypto from 'crypto';

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const RAZORPAY_TIMEOUT_MS = 15000;

export interface RazorpayGatewayStatus {
  configured: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  webhookConfigured: boolean;
  keyIdPublic: string | null;
}

export function getRazorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  return { keyId, keySecret, webhookSecret };
}

export function getRazorpayStatus(): RazorpayGatewayStatus {
  const { keyId, keySecret, webhookSecret } = getRazorpayConfig();
  const configured = Boolean(keyId && keySecret);
  let mode: 'live' | 'test' | 'unconfigured' = 'unconfigured';
  if (configured) {
    mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
  }
  return {
    configured,
    mode,
    webhookConfigured: Boolean(webhookSecret),
    keyIdPublic: configured ? keyId : null,
  };
}

function getBasicAuthHeader(): string {
  const { keyId, keySecret } = getRazorpayConfig();
  if (!keyId || !keySecret) {
    throw new Error('Razorpay credentials are not configured on the server.');
  }
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
}

export function isValidRazorpayOrderId(orderId: string): boolean {
  return /^order_[A-Za-z0-9]+$/.test(orderId);
}

export function isValidRazorpayPaymentId(paymentId: string): boolean {
  return /^pay_[A-Za-z0-9]+$/.test(paymentId);
}

function timingSafeHexEqual(expectedHex: string, providedHex: string): boolean {
  const normalizedExpected = expectedHex.toLowerCase();
  const normalizedProvided = providedHex.trim().toLowerCase();
  if (!/^[a-f0-9]+$/.test(normalizedProvided)) {
    return false;
  }
  const expectedBuf = Buffer.from(normalizedExpected, 'utf8');
  const providedBuf = Buffer.from(normalizedProvided, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; status: string }> {
  if (!Number.isFinite(params.amountInr) || params.amountInr < 1) {
    throw new Error('Order amount must be at least 1 INR.');
  }

  const response = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: 'POST',
    signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    headers: {
      Authorization: getBasicAuthHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(params.amountInr * 100),
      currency: 'INR',
      receipt: params.receipt.slice(0, 40),
      payment_capture: 1,
      notes: params.notes,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error(`Razorpay order creation failed (${response.status}):`, errText.slice(0, 300));
    throw new Error(`Unable to create Razorpay payment order (status ${response.status}).`);
  }

  return (await response.json()) as {
    id: string;
    amount: number;
    currency: string;
    status: string;
  };
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const { keySecret } = getRazorpayConfig();
  if (!keySecret) return false;
  if (
    !isValidRazorpayOrderId(params.razorpayOrderId) ||
    !isValidRazorpayPaymentId(params.razorpayPaymentId)
  ) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  return timingSafeHexEqual(expected, params.razorpaySignature);
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): boolean {
  const { webhookSecret } = getRazorpayConfig();
  if (!webhookSecret || !signatureHeader || rawBody.length === 0) return false;

  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return timingSafeHexEqual(expected, signatureHeader);
}

export async function fetchRazorpayPaymentDetails(paymentId: string): Promise<{
  id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
  method: string;
}> {
  if (!isValidRazorpayPaymentId(paymentId)) {
    throw new Error('Invalid Razorpay payment ID format.');
  }

  const response = await fetch(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
    headers: {
      Authorization: getBasicAuthHeader(),
    },
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error(`Razorpay payment fetch failed (${response.status}):`, errText.slice(0, 300));
    throw new Error(`Failed to verify payment with Razorpay (status ${response.status}).`);
  }

  return (await response.json()) as {
    id: string;
    order_id: string;
    status: string;
    amount: number;
    currency: string;
    method: string;
  };
}

export async function createRazorpayRefund(params: {
  paymentId: string;
  amountInr: number;
  reason: string;
}): Promise<{ id: string; amount: number; status: string }> {
  if (!isValidRazorpayPaymentId(params.paymentId)) {
    throw new Error('Invalid Razorpay payment ID format.');
  }
  if (!Number.isFinite(params.amountInr) || params.amountInr < 1) {
    throw new Error('Refund amount must be at least 1 INR.');
  }

  const response = await fetch(
    `${RAZORPAY_API_BASE}/payments/${encodeURIComponent(params.paymentId)}/refund`,
    {
      method: 'POST',
      signal: AbortSignal.timeout(RAZORPAY_TIMEOUT_MS),
      headers: {
        Authorization: getBasicAuthHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(params.amountInr * 100),
        notes: {
          reason: params.reason.slice(0, 200),
          platform: 'SENGRA TOP-UP',
        },
      }),
    }
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error(`Razorpay refund request failed (${response.status}):`, errText.slice(0, 300));
    throw new Error(`Razorpay refund request failed (status ${response.status}).`);
  }

  return (await response.json()) as { id: string; amount: number; status: string };
}
