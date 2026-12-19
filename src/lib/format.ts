import type { OrderStatus, TicketStatus } from '../types';

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTime(iso: string): string {
  const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function getOrderStatusMeta(status: OrderStatus): {
  label: string;
  textClass: string;
  description: string;
} {
  switch (status) {
    case 'pending':
      return {
        label: 'Pending',
        textClass: 'text-slate-300',
        description: 'Order created and awaiting payment initiation.',
      };
    case 'payment_pending':
      return {
        label: 'Payment Pending',
        textClass: 'text-amber-400',
        description: 'Awaiting verified payment confirmation from Razorpay.',
      };
    case 'paid':
      return {
        label: 'Paid',
        textClass: 'text-sky-400',
        description: 'Payment cryptographically verified. Queued for manual fulfillment.',
      };
    case 'processing':
      return {
        label: 'Processing',
        textClass: 'text-violet-400',
        description: 'Our operations team is currently fulfilling your top-up.',
      };
    case 'completed':
      return {
        label: 'Completed',
        textClass: 'text-emerald-400',
        description: 'Top-up delivered to your Player ID.',
      };
    case 'failed':
      return {
        label: 'Failed',
        textClass: 'text-rose-400',
        description: 'Payment was not completed or failed verification.',
      };
    case 'refunded':
      return {
        label: 'Refunded',
        textClass: 'text-indigo-300',
        description: 'Payment has been refunded to the original source.',
      };
  }
}

export function getTicketStatusMeta(status: TicketStatus): {
  label: string;
  textClass: string;
} {
  switch (status) {
    case 'open':
      return { label: 'Open', textClass: 'text-amber-400' };
    case 'in_progress':
      return { label: 'In Progress', textClass: 'text-sky-400' };
    case 'resolved':
      return { label: 'Resolved', textClass: 'text-emerald-400' };
    case 'closed':
      return { label: 'Closed', textClass: 'text-slate-400' };
  }
}

export function buildWhatsAppUrl(number: string, message: string): string {
  const digits = number.replace(/[^0-9]/g, '');
  if (!digits) return 'https://wa.me/';
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
