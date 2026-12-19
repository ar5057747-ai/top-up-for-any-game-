import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Info,
  Lock,
  MessageCircle,
  Tag,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { GameLogo } from '../components/GameLogo';
import { apiRequest, ApiError } from '../lib/api';
import { buildWhatsAppUrl, formatINR, getOrderStatusMeta } from '../lib/format';
import type { Game, Order, Product, PublicSettings, SavedPlayerId, User } from '../types';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (res: unknown) => void) => void;
    };
  }
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface GamePageProps {
  slug: string;
  initialProductId?: number | null;
  user: User | null;
  settings: PublicSettings | null;
  onNavigate: (path: string) => void;
  onOrderCreated: () => void;
}

export function GamePage({
  slug,
  initialProductId,
  user,
  settings,
  onNavigate,
  onOrderCreated,
}: GamePageProps) {
  const [game, setGame] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [savedIds, setSavedIds] = useState<SavedPlayerId[]>([]);
  const [playerId, setPlayerId] = useState('');
  const [serverZone, setServerZone] = useState('');
  const [customerName, setCustomerName] = useState(user?.name || '');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [savePlayerIdAfter, setSavePlayerIdAfter] = useState(false);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    description: string;
    discount_amount_inr: number;
  } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);
  const [paymentMessage, setPaymentMessage] = useState<string | null>(null);
  const [initiatingPayment, setInitiatingPayment] = useState(false);

  // Idempotency key resets when package or player ID changes
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  useEffect(() => {
    setCustomerName((prev) => prev || user?.name || '');
    setCustomerEmail((prev) => prev || user?.email || '');
    setCustomerPhone((prev) => prev || user?.phone || '');
  }, [user]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setCreatedOrder(null);
    setPaymentMessage(null);
    setAppliedPromo(null);

    apiRequest<{ game: Game }>(`/api/games/${encodeURIComponent(slug)}`)
      .then((res) => {
        if (!active) return;
        setGame(res.game);
        const list = res.game.products || [];
        if (initialProductId && list.some((p) => p.id === initialProductId)) {
          setSelectedProductId(initialProductId);
        } else if (list.length > 0) {
          const popular = list.find((p) => p.is_popular === 1);
          setSelectedProductId(popular ? popular.id : list[0].id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load game details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, initialProductId]);

  useEffect(() => {
    if (!user) {
      setSavedIds([]);
      return;
    }
    apiRequest<{ player_ids: SavedPlayerId[] }>('/api/account/player-ids')
      .then((res) => setSavedIds(res.player_ids))
      .catch(() => {});
  }, [user]);

  const gameSavedIds = useMemo(
    () => (game ? savedIds.filter((s) => s.game_id === game.id) : []),
    [savedIds, game]
  );

  const selectedProduct: Product | null = useMemo(() => {
    if (!game?.products || !selectedProductId) return null;
    return game.products.find((p) => p.id === selectedProductId) || null;
  }, [game, selectedProductId]);

  const resetIdempotency = () => {
    setIdempotencyKey(
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    );
  };

  const handleSelectProduct = (productId: number) => {
    setSelectedProductId(productId);
    setAppliedPromo(null);
    setPromoError(null);
    setCheckoutError(null);
    resetIdempotency();
  };

  const handleApplyPromo = async () => {
    if (!selectedProduct || !promoInput.trim()) return;
    setValidatingPromo(true);
    setPromoError(null);
    try {
      const res = await apiRequest<{
        code: string;
        description: string;
        discount_amount_inr: number;
      }>('/api/discounts/validate', {
        method: 'POST',
        body: { code: promoInput.trim(), product_id: selectedProduct.id },
      });
      setAppliedPromo(res);
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err instanceof Error ? err.message : 'Promo code could not be applied.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const finalTotalInr = selectedProduct
    ? Math.max(1, selectedProduct.price_inr - (appliedPromo?.discount_amount_inr || 0))
    : 0;

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!game || !selectedProduct) return;
    setCheckoutError(null);
    setSubmitting(true);

    try {
      if (user && savePlayerIdAfter && playerId.trim()) {
        await apiRequest('/api/account/player-ids', {
          method: 'POST',
          body: {
            game_id: game.id,
            label: `${game.short_name} Main`,
            player_id: playerId.trim(),
            server_zone: serverZone.trim(),
          },
        }).catch(() => {});
      }

      const res = await apiRequest<{
        order: Order;
        razorpay: { configured: boolean; mode: string };
      }>('/api/orders', {
        method: 'POST',
        body: {
          game_id: game.id,
          product_id: selectedProduct.id,
          player_id: playerId.trim(),
          server_zone: serverZone.trim(),
          customer_name: customerName.trim(),
          customer_email: customerEmail.trim(),
          customer_phone: customerPhone.trim(),
          discount_code: appliedPromo?.code || '',
          idempotency_key: idempotencyKey,
        },
      });

      setCreatedOrder(res.order);
      onOrderCreated();
    } catch (err) {
      setCheckoutError(err instanceof Error ? err.message : 'Unable to create your order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRazorpayPay = async () => {
    if (!createdOrder) return;
    setCheckoutError(null);
    setPaymentMessage(null);
    setInitiatingPayment(true);

    try {
      const rzpData = await apiRequest<{
        key_id: string;
        razorpay_order_id: string;
        amount_paise: number;
        currency: string;
        order_number: string;
        prefill: { name: string; email: string; contact?: string };
      }>('/api/payments/razorpay/create-order', {
        method: 'POST',
        body: {
          order_number: createdOrder.order_number,
          customer_email: createdOrder.customer_email,
        },
      });

      setCreatedOrder((prev) => (prev ? { ...prev, status: 'payment_pending' } : prev));

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        setCheckoutError(
          'Unable to load Razorpay Checkout script. Please check your network or disable script blockers.'
        );
        return;
      }

      const rzp = new window.Razorpay({
        key: rzpData.key_id,
        amount: rzpData.amount_paise,
        currency: rzpData.currency,
        name: 'SENGRA TOP-UP',
        description: `${createdOrder.game_name} — ${createdOrder.product_name}`,
        order_id: rzpData.razorpay_order_id,
        prefill: rzpData.prefill,
        notes: {
          order_number: createdOrder.order_number,
          player_id: createdOrder.player_id,
        },
        theme: {
          color: '#2563EB',
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await apiRequest<{
              verified: boolean;
              order: Order;
              message: string;
            }>('/api/payments/razorpay/verify', {
              method: 'POST',
              body: {
                order_number: createdOrder.order_number,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            setCreatedOrder(verifyRes.order);
            setPaymentMessage(verifyRes.message);
            onOrderCreated();
          } catch (verifyErr) {
            setCheckoutError(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment verification failed on the server.'
            );
          }
        },
      });

      rzp.open();
    } catch (err) {
      if (err instanceof ApiError && err.data?.gateway_configured === false) {
        setCheckoutError(err.message);
      } else {
        setCheckoutError(err instanceof Error ? err.message : 'Unable to start Razorpay payment.');
      }
    } finally {
      setInitiatingPayment(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-14">
        <div className="h-8 w-52 rounded bg-white/[0.06] animate-pulse" />
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 h-96 rounded-xl bg-white/[0.04] animate-pulse" />
          <div className="lg:col-span-5 h-96 rounded-xl bg-white/[0.04] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !game) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Game Not Found</h1>
        <p className="mt-2 text-sm text-slate-400">{error || 'This game is no longer available.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="sengra-gradient-btn mt-6 rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Back to Catalog
        </button>
      </div>
    );
  }

  const orderStatusMeta = createdOrder ? getOrderStatusMeta(createdOrder.status) : null;
  const whatsappHelpUrl = createdOrder
    ? buildWhatsAppUrl(
        settings?.whatsapp_number || '919800000000',
        `Hello SENGRA TOP-UP Support, I placed order ${createdOrder.order_number} for ${createdOrder.game_name} (${createdOrder.product_name}).`
      )
    : '#';

  return (
    <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-8 sm:py-12">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to All Games</span>
      </button>

      {/* Game Banner Header */}
      <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-8">
          <div
            className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E111A]"
            style={{
              backgroundImage: `radial-gradient(ellipse 65% 80% at 0% 0%, ${game.accent_color}22 0%, rgba(14,17,26,0) 65%)`,
            }}
          >
            <div className="p-6 flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="shrink-0">
                <GameLogo
                  logoUrl={game.logo_url}
                  name={game.name}
                  shortName={game.short_name}
                  currencyName={game.currency_name}
                  accentColor={game.accent_color}
                  variant="header"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-blue-300">
                  {game.category} · {game.currency_name} · INR Checkout
                </p>
                <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                  {game.name}
                </h1>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed max-w-xl">
                  {game.description}
                </p>
              </div>
            </div>
            <div className="px-6 py-3.5 border-t border-white/[0.06] bg-[#0B0E17]/70 text-xs text-slate-400 flex flex-wrap items-center justify-between gap-2">
              <span>{game.publisher_note}</span>
              <span className="text-slate-500">Manual fulfillment after payment verification</span>
            </div>
          </div>

          {/* Step 1: Select Package */}
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              01. Choose a {game.currency_name} Package
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              All prices are listed in Indian Rupees (INR) and updated live from the store catalog.
            </p>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {(game.products || []).map((product) => {
                const selected = selectedProductId === product.id;
                return (
                  <button
                    key={product.id}
                    type="button"
                    disabled={Boolean(createdOrder)}
                    onClick={() => handleSelectProduct(product.id)}
                    className={`text-left rounded-xl border p-4 transition-all cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed ${
                      selected
                        ? 'border-blue-500 bg-blue-600/10 ring-1 ring-blue-500/40'
                        : 'border-white/[0.08] bg-[#0E111A] hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-display text-base font-bold text-white">
                          {product.name}
                        </p>
                        <p className="mt-1 text-xs font-mono text-slate-400 tabular-nums">
                          {product.currency_amount.toLocaleString('en-IN')} {game.currency_name}
                          {product.bonus_amount > 0
                            ? ` + ${product.bonus_amount} Bonus`
                            : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-base font-bold text-white tabular-nums">
                          {formatINR(product.price_inr)}
                        </p>
                        {product.original_price_inr &&
                          product.original_price_inr > product.price_inr && (
                            <p className="font-mono text-xs text-slate-500 line-through tabular-nums">
                              {formatINR(product.original_price_inr)}
                            </p>
                          )}
                      </div>
                    </div>

                    {(product.discount_percent > 0 ||
                      product.is_popular === 1 ||
                      product.is_custom === 1) && (
                      <div className="mt-3 pt-2.5 border-t border-white/[0.06] flex items-center gap-2 text-xs">
                        {product.discount_percent > 0 && (
                          <span className="text-emerald-400 font-medium">
                            {product.discount_percent}% Off
                          </span>
                        )}
                        {product.is_popular === 1 && (
                          <span className="text-blue-300">Popular Choice</span>
                        )}
                        {product.is_custom === 1 && (
                          <span className="text-violet-300">Custom Bundle</span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Player ID & Delivery Details */}
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              02. Enter Player & Contact Details
            </h2>
            <p className="mt-1 text-sm text-slate-400">{game.player_id_hint}</p>

            {gameSavedIds.length > 0 && !createdOrder && (
              <div className="mt-4">
                <p className="text-xs font-medium text-slate-400 mb-2">
                  Fill from your saved {game.short_name} IDs:
                </p>
                <div className="flex flex-wrap gap-2">
                  {gameSavedIds.map((saved) => (
                    <button
                      key={saved.id}
                      type="button"
                      onClick={() => {
                        setPlayerId(saved.player_id);
                        setServerZone(saved.server_zone || '');
                        resetIdempotency();
                      }}
                      className="rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-500/20 cursor-pointer"
                    >
                      {saved.label}: <span className="font-mono">{saved.player_id}</span>
                      {saved.server_zone ? ` (${saved.server_zone})` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form
              id="sengra-order-form"
              onSubmit={handleCreateOrder}
              className="mt-4 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className={game.requires_server_id ? '' : 'sm:col-span-2'}>
                  <label htmlFor="player-id" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {game.player_id_label} *
                  </label>
                  <input
                    id="player-id"
                    type="text"
                    required
                    disabled={Boolean(createdOrder)}
                    value={playerId}
                    onChange={(e) => {
                      setPlayerId(e.target.value);
                      resetIdempotency();
                    }}
                    placeholder={`Enter your ${game.player_id_label}`}
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                  />
                </div>

                {game.requires_server_id === 1 && (
                  <div>
                    <label htmlFor="server-zone" className="block text-xs font-medium text-slate-300 mb-1.5">
                      {game.server_id_label || 'Server / Zone ID'} *
                    </label>
                    <input
                      id="server-zone"
                      type="text"
                      required
                      disabled={Boolean(createdOrder)}
                      value={serverZone}
                      onChange={(e) => setServerZone(e.target.value)}
                      placeholder="e.g. 1234"
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="cust-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    disabled={Boolean(createdOrder)}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label htmlFor="cust-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Address (for receipt & tracking) *
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    required
                    disabled={Boolean(createdOrder)}
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cust-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Phone / WhatsApp Number (Optional)
                </label>
                <input
                  id="cust-phone"
                  type="tel"
                  disabled={Boolean(createdOrder)}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none disabled:opacity-60"
                />
              </div>

              {user && !createdOrder && (
                <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={savePlayerIdAfter}
                    onChange={(e) => setSavePlayerIdAfter(e.target.checked)}
                    className="rounded border-white/20 bg-[#07080D] text-blue-600 focus:ring-blue-500"
                  />
                  <span>Save this {game.player_id_label} to my SENGRA account for faster future recharges</span>
                </label>
              )}
            </form>
          </div>
        </div>

        {/* Sticky Contiguous Purchase Module */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="rounded-xl border border-white/[0.1] bg-[#0E111A] p-6">
            <h2 className="font-display text-lg font-bold text-white">Order Summary</h2>

            {selectedProduct ? (
              <div className="mt-4 space-y-4">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-white/[0.06]">
                  <div>
                    <p className="text-xs text-slate-400">{game.name}</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-white">
                      {selectedProduct.name}
                    </p>
                    {playerId.trim() && (
                      <p className="mt-1 text-xs font-mono text-blue-300">
                        {game.player_id_label}: {playerId.trim()}
                        {serverZone.trim() ? ` · Zone ${serverZone.trim()}` : ''}
                      </p>
                    )}
                  </div>
                  <p className="font-mono text-base font-semibold text-white tabular-nums">
                    {formatINR(selectedProduct.price_inr)}
                  </p>
                </div>

                {/* Promo code entry */}
                {!createdOrder && (
                  <div>
                    <label htmlFor="promo-code" className="block text-xs font-medium text-slate-300 mb-1.5">
                      Promo Code
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="promo-code"
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="e.g. SENGRA10"
                        className="flex-1 rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={validatingPromo || !promoInput.trim()}
                        onClick={handleApplyPromo}
                        className="rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer"
                      >
                        {validatingPromo ? 'Checking...' : 'Apply'}
                      </button>
                    </div>
                    {promoError && <p className="mt-1.5 text-xs text-rose-400">{promoError}</p>}
                    {appliedPromo && (
                      <div className="mt-2 flex items-center justify-between text-xs text-emerald-400">
                        <span className="inline-flex items-center gap-1.5">
                          <Tag className="w-3.5 h-3.5" />
                          {appliedPromo.code} applied (-{formatINR(appliedPromo.discount_amount_inr)})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedPromo(null);
                            setPromoInput('');
                          }}
                          className="text-slate-400 hover:text-white underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Totals */}
                <div className="space-y-2 pt-2 border-t border-white/[0.06] text-sm">
                  <div className="flex justify-between text-slate-400">
                    <span>Package Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(createdOrder ? createdOrder.subtotal_inr : selectedProduct.price_inr)}
                    </span>
                  </div>
                  {(createdOrder ? createdOrder.discount_amount_inr : appliedPromo?.discount_amount_inr || 0) > 0 && (
                    <div className="flex justify-between text-emerald-400">
                      <span>Discount ({createdOrder?.discount_code || appliedPromo?.code})</span>
                      <span className="font-mono tabular-nums">
                        -{formatINR(createdOrder ? createdOrder.discount_amount_inr : appliedPromo!.discount_amount_inr)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-white/[0.08] text-base font-bold text-white">
                    <span>Total Payable (INR)</span>
                    <span className="font-mono text-lg tabular-nums">
                      {formatINR(createdOrder ? createdOrder.total_inr : finalTotalInr)}
                    </span>
                  </div>
                </div>

                {checkoutError && (
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{checkoutError}</span>
                  </div>
                )}

                {paymentMessage && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{paymentMessage}</span>
                  </div>
                )}

                {/* Step 3 & 4: Confirm Order -> Payment Gateway */}
                {!createdOrder ? (
                  <>
                    <button
                      type="submit"
                      form="sengra-order-form"
                      disabled={submitting}
                      className="sengra-gradient-btn w-full rounded-lg px-5 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      {submitting
                        ? 'Creating Order...'
                        : `Confirm Order — ${formatINR(finalTotalInr)}`}
                    </button>

                    <div className="pt-2 space-y-2 text-xs text-slate-400">
                      <p className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span>
                          Card numbers and UPI PINs are never handled or stored by SENGRA TOP-UP.
                        </span>
                      </p>
                      <p className="flex items-center gap-2">
                        <Info className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span>
                          Payment methods via Razorpay:{' '}
                          {(settings?.enabled_payment_methods || ['UPI', 'Cards', 'Net Banking']).join(', ')}.
                        </span>
                      </p>
                    </div>
                  </>
                ) : (
                  <div className="space-y-4 pt-2 border-t border-white/[0.08]">
                    <div className="rounded-lg border border-white/[0.08] bg-[#07080D] p-4 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Order Reference</span>
                        <span className="font-mono font-bold text-white">
                          {createdOrder.order_number}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-400">Current Status</span>
                        <span className={`font-semibold ${orderStatusMeta?.textClass}`}>
                          {orderStatusMeta?.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 pt-1">{orderStatusMeta?.description}</p>
                    </div>

                    {['pending', 'payment_pending', 'failed'].includes(createdOrder.status) && (
                      <>
                        {settings?.razorpay_configured ? (
                          <button
                            type="button"
                            disabled={initiatingPayment}
                            onClick={handleRazorpayPay}
                            className="sengra-gradient-btn w-full inline-flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                          >
                            <CreditCard className="w-4 h-4" />
                            <span>
                              {initiatingPayment
                                ? 'Opening Razorpay...'
                                : `Pay ${formatINR(createdOrder.total_inr)} via Razorpay`}
                            </span>
                          </button>
                        ) : (
                          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 space-y-2.5 text-xs text-amber-100">
                            <p className="font-semibold text-amber-300">
                              Razorpay Gateway Configuration Required
                            </p>
                            <p className="leading-relaxed text-amber-100/90">
                              Your order <span className="font-mono font-semibold">{createdOrder.order_number}</span>{' '}
                              is saved as <strong>Pending</strong>. Because live/test Razorpay API
                              credentials are not yet set in server environment variables, online
                              payment cannot be completed right now. Orders are never falsely marked
                              as paid without verified gateway confirmation.
                            </p>
                            <div className="pt-1 flex flex-wrap gap-2">
                              <a
                                href={whatsappHelpUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/25"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                Contact Support on WhatsApp
                              </a>
                            </div>
                          </div>
                        )}
                      </>
                    )}

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/track/${encodeURIComponent(createdOrder.order_number)}`)
                        }
                        className="flex-1 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.08] cursor-pointer"
                      >
                        Track This Order
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCreatedOrder(null);
                          setPaymentMessage(null);
                          setCheckoutError(null);
                          resetIdempotency();
                        }}
                        className="rounded-lg border border-white/10 px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                      >
                        New Order
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-400">Select a package to see your order total.</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
