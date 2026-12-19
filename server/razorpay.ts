import crypto from 'crypto';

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

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; status: string }> {
  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: getBasicAuthHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(params.amountInr * 100),
      currency: 'INR',
      receipt: params.receipt,
      payment_capture: 1,
      notes: params.notes,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (${response.status}): ${errText.slice(0, 200)}`);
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

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${params.razorpayOrderId}|${params.razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(params.razorpaySignature.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyRazorpayWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined
): boolean {
  const { webhookSecret } = getRazorpayConfig();
  if (!webhookSecret || !signatureHeader) return false;

  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signatureHeader.trim(), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export async function fetchRazorpayPaymentDetails(paymentId: string): Promise<{
  id: string;
  order_id: string;
  status: string;
  amount: number;
  currency: string;
  method: string;
}> {
  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
    throw new Error('Invalid Razorpay payment ID format.');
  }
  const response = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'GET',
    headers: {
      Authorization: getBasicAuthHeader(),
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to verify payment with Razorpay (${response.status}).`);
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
  if (!/^pay_[A-Za-z0-9]+$/.test(params.paymentId)) {
    throw new Error('Invalid Razorpay payment ID format.');
  }
  const response = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}/refund`,
    {
      method: 'POST',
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
    throw new Error(`Razorpay refund request failed (${response.status}): ${errText.slice(0, 200)}`);
  }

  return (await response.json()) as { id: string; amount: number; status: string };
}
