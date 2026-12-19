import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  MessageCircle,
  Search,
  XCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import {
  buildWhatsAppUrl,
  formatDateTime,
  formatINR,
  getOrderStatusMeta,
} from '../lib/format';
import type { Order, OrderStatus, PublicSettings, User } from '../types';

const HAPPY_PATH_STEPS: Array<{ key: OrderStatus; label: string }> = [
  { key: 'pending', label: 'Pending' },
  { key: 'payment_pending', label: 'Payment Pending' },
  { key: 'paid', label: 'Paid' },
  { key: 'processing', label: 'Processing' },
  { key: 'completed', label: 'Completed' },
];

interface TrackOrderPageProps {
  initialOrderNumber?: string;
  user: User | null;
  settings: PublicSettings | null;
  onNavigate: (path: string) => void;
}

export function TrackOrderPage({
  initialOrderNumber = '',
  user,
  settings,
  onNavigate,
}: TrackOrderPageProps) {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [verification, setVerification] = useState(user?.email || '');
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performLookup = async (targetOrder: string, targetVerify: string) => {
    const cleanedOrder = targetOrder.trim().toUpperCase();
    if (!cleanedOrder) {
      setError('Please enter your Order ID.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        order_number: cleanedOrder,
        verification: targetVerify.trim(),
      });
      const res = await apiRequest<{ order: Order }>(`/api/orders/track?${qs.toString()}`);
      setOrder(res.order);
    } catch (err) {
      setOrder(null);
      setError(err instanceof Error ? err.message : 'Unable to locate this order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderNumber) {
      setOrderNumber(initialOrderNumber);
      if (user) {
        performLookup(initialOrderNumber, user.email);
      }
    }
  }, [initialOrderNumber, user]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(orderNumber, verification);
  };

  const activeStepIndex = order
    ? HAPPY_PATH_STEPS.findIndex((s) => s.key === order.status)
    : -1;

  const statusMeta = order ? getOrderStatusMeta(order.status) : null;

  return (
    <div className="mx-auto max-w-[960px] px-4 sm:px-6 py-10 sm:py-14">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Track Your Order
        </h1>
        <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
          Enter your SENGRA Order ID and the email address or Player ID used at checkout to inspect
          live payment verification and manual fulfillment progress.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-8 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
      >
        <div className="md:col-span-5">
          <label htmlFor="track-order-id" className="block text-xs font-medium text-slate-300 mb-1.5">
            Order ID *
          </label>
          <input
            id="track-order-id"
            type="text"
            required
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
            placeholder="SNG-20261218-XXXXXX"
            className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="md:col-span-5">
          <label htmlFor="track-verify" className="block text-xs font-medium text-slate-300 mb-1.5">
            Email Address or Player ID {user ? '(Optional if signed in)' : '*'}
          </label>
          <input
            id="track-verify"
            type="text"
            required={!user}
            value={verification}
            onChange={(e) => setVerification(e.target.value)}
            placeholder="you@example.com or 1234567890"
            className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={loading}
            className="sengra-gradient-btn w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? '...' : 'Track'}</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="mt-6 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {order && statusMeta && (
        <div className="mt-8 space-y-6">
          <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-white/[0.06]">
              <div>
                <p className="text-xs text-slate-400 font-mono">
                  {order.order_number} · Placed {formatDateTime(order.created_at)}
                </p>
                <h2 className="mt-1 font-display text-2xl font-bold text-white">
                  {order.game_name} — {order.product_name}
                </h2>
              </div>
              <div className="text-left sm:text-right">
                <p className={`text-sm font-semibold ${statusMeta.textClass}`}>
                  Status: {statusMeta.label}
                </p>
                <p className="mt-0.5 text-xs text-slate-400">{statusMeta.description}</p>
              </div>
            </div>

            {/* Order Status Timeline */}
            {order.status === 'failed' || order.status === 'refunded' ? (
              <div className="py-5 flex items-center gap-3 text-sm">
                <XCircle
                  className={`w-5 h-5 shrink-0 ${
                    order.status === 'failed' ? 'text-rose-400' : 'text-indigo-300'
                  }`}
                />
                <span className="text-slate-200">
                  {order.status === 'failed'
                    ? 'Payment failed or was cancelled before confirmation. No charges were captured by SENGRA TOP-UP.'
                    : 'This order was refunded via Razorpay. Refund settlements typically reflect in 5–7 business days.'}
                </span>
              </div>
            ) : (
              <div className="py-6">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {HAPPY_PATH_STEPS.map((step, idx) => {
                    const reached = activeStepIndex >= idx;
                    const current = activeStepIndex === idx;
                    return (
                      <div
                        key={step.key}
                        className={`rounded-lg border p-3.5 ${
                          current
                            ? 'border-blue-500/60 bg-blue-600/10'
                            : reached
                              ? 'border-emerald-500/30 bg-emerald-500/5'
                              : 'border-white/[0.06] bg-[#07080D]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {reached ? (
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                current ? 'text-blue-400' : 'text-emerald-400'
                              }`}
                            />
                          ) : (
                            <Clock className="w-4 h-4 shrink-0 text-slate-600" />
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              reached ? 'text-white' : 'text-slate-500'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Order Details Table */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-5 border-t border-white/[0.06] text-sm">
              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-semibold text-white">Delivery Target</h3>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">Player ID</span>
                  <span className="font-mono text-white">{order.player_id}</span>
                </div>
                {order.server_zone && (
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-400">Server / Zone ID</span>
                    <span className="font-mono text-white">{order.server_zone}</span>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">Fulfillment Mode</span>
                  <span className="text-slate-200 capitalize">{order.fulfillment_mode} Desk</span>
                </div>
                {order.fulfillment_note && (
                  <div className="pt-2">
                    <p className="text-xs text-slate-400">Fulfillment Note</p>
                    <p className="mt-1 text-xs text-slate-200 bg-[#07080D] rounded-lg p-3 border border-white/[0.06]">
                      {order.fulfillment_note}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="font-display text-sm font-semibold text-white">Billing & Payment</h3>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-400">Subtotal</span>
                  <span className="font-mono text-slate-200 tabular-nums">
                    {formatINR(order.subtotal_inr)}
                  </span>
                </div>
                {order.discount_amount_inr > 0 && (
                  <div className="flex justify-between gap-4 text-emerald-400">
                    <span>Promo ({order.discount_code})</span>
                    <span className="font-mono tabular-nums">
                      -{formatINR(order.discount_amount_inr)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-4 font-semibold text-white pt-1.5 border-t border-white/[0.06]">
                  <span>Total (INR)</span>
                  <span className="font-mono tabular-nums">{formatINR(order.total_inr)}</span>
                </div>
                <div className="flex justify-between gap-4 text-xs pt-1">
                  <span className="text-slate-400">Gateway Verification</span>
                  <span className="font-mono text-slate-300">
                    {order.payment?.gateway_payment_id
                      ? `${order.payment.gateway_payment_id} (${order.payment.verified_via || order.payment.status})`
                      : 'Not yet paid'}
                  </span>
                </div>
                {order.payment?.refund_id && (
                  <div className="flex justify-between gap-4 text-xs text-indigo-300">
                    <span>Refund Reference</span>
                    <span className="font-mono">{order.payment.refund_id}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-white/[0.06] flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onNavigate(`/support?order=${encodeURIComponent(order.order_number)}`)
                }
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.08] cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-blue-400" />
                <span>Report an Issue with this Order</span>
              </button>

              <a
                href={buildWhatsAppUrl(
                  settings?.whatsapp_number || '919800000000',
                  `Hello SENGRA TOP-UP Support, I need an update on Order ${order.order_number}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                <span>Ask on WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
