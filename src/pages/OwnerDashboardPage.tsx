import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Gamepad2,
  LifeBuoy,
  Package,
  Plus,
  RefreshCw,
  Settings,
  Shield,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { GameLogo } from '../components/GameLogo';
import { apiRequest } from '../lib/api';
import {
  formatDateTime,
  formatINR,
  getOrderStatusMeta,
  getTicketStatusMeta,
} from '../lib/format';
import type {
  Discount,
  Game,
  Order,
  OrderStatus,
  OwnerAnalytics,
  Product,
  PublicSettings,
  SupportTicket,
  TicketStatus,
  User,
} from '../types';

type OwnerTab =
  | 'overview'
  | 'games'
  | 'products'
  | 'orders'
  | 'discounts'
  | 'users'
  | 'tickets'
  | 'settings';

interface OwnerUserRow extends User {
  order_count: number;
  total_spent_inr: number;
}

interface GatewayDiagnostics {
  provider: string;
  razorpay_key_id_set: boolean;
  razorpay_key_secret_set: boolean;
  razorpay_webhook_secret_set: boolean;
  mode: 'live' | 'test' | 'unconfigured';
  webhook_endpoint: string;
}

interface OwnerDashboardPageProps {
  user: User | null;
  onAuthSuccess: (token: string, user: User) => void;
  onLogout: () => void;
  onStoreChanged: () => void;
}

export function OwnerDashboardPage({
  user,
  onAuthSuccess,
  onLogout,
  onStoreChanged,
}: OwnerDashboardPageProps) {
  const [ownerStatus, setOwnerStatus] = useState<{
    owner_claimed: boolean;
    env_managed: boolean;
  } | null>(null);

  // Claim / Login state
  const [authName, setAuthName] = useState('Store Owner');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard state
  const [tab, setTab] = useState<OwnerTab>('overview');
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<OwnerAnalytics | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [users, setUsers] = useState<OwnerUserRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [storeSettings, setStoreSettings] = useState<PublicSettings | null>(null);
  const [gatewayDiag, setGatewayDiag] = useState<GatewayDiagnostics | null>(null);

  // Game form state
  const [editingGameId, setEditingGameId] = useState<number | null>(null);
  const [gameForm, setGameForm] = useState({
    name: '',
    short_name: '',
    slug: '',
    category: 'Battle Royale',
    currency_name: 'Diamonds',
    publisher_note: 'Independent INR top-up desk · Manual fulfillment after payment verification',
    description: '',
    banner_url: '',
    logo_url: '',
    accent_color: '#2563EB',
    player_id_label: 'Player UID',
    player_id_hint: 'Copy your Player ID from your in-game profile screen.',
    requires_server_id: false,
    server_id_label: 'Server / Zone ID',
    is_featured: true,
    is_active: true,
    sort_order: 10,
  });

  // Product form state
  const [productFilterGameId, setProductFilterGameId] = useState<number | 'all'>('all');
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [productForm, setProductForm] = useState({
    game_id: 1,
    name: '',
    currency_amount: 100,
    bonus_amount: 0,
    price_inr: 80,
    original_price_inr: 90,
    discount_percent: 10,
    is_popular: false,
    is_custom: false,
    is_active: true,
    sort_order: 10,
  });

  // Orders filter & inline update
  const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | 'all'>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [editOrderStatus, setEditOrderStatus] = useState<OrderStatus>('pending');
  const [editFulfillmentNote, setEditFulfillmentNote] = useState('');
  const [refundReason, setRefundReason] = useState('');

  // Discount form
  const [discountForm, setDiscountForm] = useState({
    code: '',
    description: '',
    discount_type: 'percent' as 'percent' | 'flat',
    discount_value: 10,
    min_order_inr: 200,
    max_discount_inr: 150,
    game_id: '' as string,
    usage_limit: 200,
    is_active: true,
  });

  // Ticket reply state
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [ticketStatusEdit, setTicketStatusEdit] = useState<TicketStatus>('in_progress');
  const [ticketReplyEdit, setTicketReplyEdit] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    whatsapp_number: '',
    whatsapp_message: '',
    support_email: '',
    fulfillment_notice: '',
    announcement_text: '',
    enabled_payment_methods: ['UPI', 'Cards', 'Net Banking', 'Wallets'] as string[],
  });

  useEffect(() => {
    apiRequest<{ owner_claimed: boolean; env_managed: boolean }>('/api/auth/owner-status')
      .then((res) => setOwnerStatus(res))
      .catch(() => {});
  }, [user]);

  const loadAllOwnerData = useCallback(async () => {
    if (!user || user.role !== 'owner') return;
    setLoading(true);
    setErrorBanner(null);
    try {
      const [an, gm, pr, ord, disc, usr, tkt, st] = await Promise.all([
        apiRequest<OwnerAnalytics>('/api/owner/analytics'),
        apiRequest<{ games: Game[] }>('/api/owner/games'),
        apiRequest<{ products: Product[] }>('/api/owner/products'),
        apiRequest<{ orders: Order[] }>('/api/owner/orders'),
        apiRequest<{ discounts: Discount[] }>('/api/owner/discounts'),
        apiRequest<{ users: OwnerUserRow[] }>('/api/owner/users'),
        apiRequest<{ tickets: SupportTicket[] }>('/api/owner/tickets'),
        apiRequest<{ settings: PublicSettings; gateway_diagnostics: GatewayDiagnostics }>(
          '/api/owner/settings'
        ),
      ]);

      setAnalytics(an);
      setGames(gm.games);
      setProducts(pr.products);
      setOrders(ord.orders);
      setDiscounts(disc.discounts);
      setUsers(usr.users);
      setTickets(tkt.tickets);
      setStoreSettings(st.settings);
      setGatewayDiag(st.gateway_diagnostics);

      if (gm.games.length > 0) {
        setProductForm((prev) =>
          gm.games.some((g) => g.id === prev.game_id) ? prev : { ...prev, game_id: gm.games[0].id }
        );
      }

      setSettingsForm({
        whatsapp_number: st.settings.whatsapp_number,
        whatsapp_message: st.settings.whatsapp_message,
        support_email: st.settings.support_email,
        fulfillment_notice: st.settings.fulfillment_notice,
        announcement_text: st.settings.announcement_text,
        enabled_payment_methods: st.settings.enabled_payment_methods,
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load owner dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAllOwnerData();
  }, [loadAllOwnerData]);

  const flashSuccess = (msg: string) => {
    setErrorBanner(null);
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 4000);
  };

  const handleOwnerAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (ownerStatus && !ownerStatus.owner_claimed) {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/claim-owner', {
          method: 'POST',
          body: { name: authName, email: authEmail, password: authPassword },
        });
        onAuthSuccess(res.token, res.user);
      } else {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: { email: authEmail, password: authPassword },
        });
        if (res.user.role !== 'owner') {
          setAuthError('This account does not have Owner privileges.');
          return;
        }
        onAuthSuccess(res.token, res.user);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Owner authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  // Unauthorized / Setup View
  if (!user || user.role !== 'owner') {
    const needsSetup = ownerStatus && !ownerStatus.owner_claimed;
    return (
      <div className="mx-auto max-w-[500px] px-4 sm:px-6 py-12 sm:py-16">
        <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 sm:p-8">
          <div className="flex items-center gap-2.5 text-blue-400">
            <Shield className="w-5 h-5" />
            <span className="text-xs font-semibold tracking-wide">
              Server-Protected Owner Console
            </span>
          </div>

          <h1 className="mt-3 font-display text-2xl font-bold text-white">
            {needsSetup ? 'First-Run Owner Account Setup' : 'Owner Management Sign In'}
          </h1>
          <p className="mt-2 text-sm text-slate-400 leading-relaxed">
            {needsSetup
              ? 'No owner account has been configured yet. Create your private store owner credentials below to lock the setup route and access the management dashboard.'
              : 'Sign in with your authorized SENGRA TOP-UP owner credentials to manage games, INR pricing, orders, support tickets, and payment settings.'}
          </p>

          {user && user.role !== 'owner' && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-200 flex items-center justify-between gap-3">
              <span>Currently signed in as customer ({user.email}).</span>
              <button
                type="button"
                onClick={onLogout}
                className="font-semibold underline text-amber-100 cursor-pointer shrink-0"
              >
                Sign Out
              </button>
            </div>
          )}

          {authError && (
            <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleOwnerAuth} className="mt-5 space-y-4">
            {needsSetup && (
              <div>
                <label htmlFor="own-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Owner Display Name *
                </label>
                <input
                  id="own-name"
                  type="text"
                  required
                  value={authName}
                  onChange={(e) => setAuthName(e.target.value)}
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="own-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                Owner Email *
              </label>
              <input
                id="own-email"
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="owner@sengratopup.in"
                className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="own-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                {needsSetup ? 'Choose Strong Password (min 8 chars) *' : 'Password *'}
              </label>
              <input
                id="own-pass"
                type="password"
                required
                minLength={needsSetup ? 8 : 1}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="sengra-gradient-btn w-full rounded-lg py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {authBusy
                ? 'Verifying...'
                : needsSetup
                  ? 'Claim Owner Account & Enter Dashboard'
                  : 'Sign In to Owner Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Handlers for CRUD operations
  const handleSaveGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    try {
      if (editingGameId) {
        await apiRequest(`/api/owner/games/${editingGameId}`, {
          method: 'PUT',
          body: gameForm,
        });
        flashSuccess('Game updated successfully.');
      } else {
        await apiRequest('/api/owner/games', {
          method: 'POST',
          body: gameForm,
        });
        flashSuccess('New game added to catalog.');
      }
      setEditingGameId(null);
      setGameForm({
        name: '',
        short_name: '',
        slug: '',
        category: 'Battle Royale',
        currency_name: 'Diamonds',
        publisher_note: 'Independent INR top-up desk · Manual fulfillment after payment verification',
        description: '',
        banner_url: '',
        logo_url: '',
        accent_color: '#2563EB',
        player_id_label: 'Player UID',
        player_id_hint: 'Copy your Player ID from your in-game profile screen.',
        requires_server_id: false,
        server_id_label: 'Server / Zone ID',
        is_featured: true,
        is_active: true,
        sort_order: 10,
      });
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save game.');
    }
  };

  const handleUploadBanner = async (gameId: number, file: File) => {
    setErrorBanner(null);
    const fd = new FormData();
    fd.append('banner', file);
    try {
      await apiRequest(`/api/owner/games/${gameId}/banner`, {
        method: 'POST',
        formData: fd,
      });
      flashSuccess('Game banner uploaded and updated.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Banner upload failed.');
    }
  };

  const handleUploadLogo = async (gameId: number, file: File) => {
    setErrorBanner(null);
    const fd = new FormData();
    fd.append('logo', file);
    try {
      await apiRequest(`/api/owner/games/${gameId}/logo`, {
        method: 'POST',
        formData: fd,
      });
      flashSuccess('Official game logo uploaded.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Logo upload failed.');
    }
  };

  const handleClearLogo = async (gameId: number) => {
    setErrorBanner(null);
    try {
      await apiRequest(`/api/owner/games/${gameId}/logo`, {
        method: 'DELETE',
      });
      flashSuccess('Logo cleared. Clean placeholder restored.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to clear logo.');
    }
  };

  const handleDeleteGame = async (gameId: number) => {
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ message?: string }>(`/api/owner/games/${gameId}`, {
        method: 'DELETE',
      });
      flashSuccess(res.message || 'Game removed from catalog.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete game.');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    try {
      const payload = {
        ...productForm,
        original_price_inr:
          productForm.original_price_inr > productForm.price_inr
            ? productForm.original_price_inr
            : null,
      };
      if (editingProductId) {
        await apiRequest(`/api/owner/products/${editingProductId}`, {
          method: 'PUT',
          body: payload,
        });
        flashSuccess('Package price and details updated.');
      } else {
        await apiRequest('/api/owner/products', {
          method: 'POST',
          body: payload,
        });
        flashSuccess('New top-up package created.');
      }
      setEditingProductId(null);
      setProductForm((prev) => ({
        ...prev,
        name: '',
        currency_amount: 100,
        bonus_amount: 0,
        price_inr: 80,
        original_price_inr: 90,
        is_popular: false,
        is_custom: false,
      }));
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save package.');
    }
  };

  const handleDeleteProduct = async (productId: number) => {
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ message?: string }>(`/api/owner/products/${productId}`, {
        method: 'DELETE',
      });
      flashSuccess(res.message || 'Package removed.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete package.');
    }
  };

  const handleUpdateOrderStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setErrorBanner(null);
    try {
      await apiRequest(`/api/owner/orders/${selectedOrder.id}/status`, {
        method: 'PATCH',
        body: {
          status: editOrderStatus,
          fulfillment_note: editFulfillmentNote,
        },
      });
      flashSuccess(`Order ${selectedOrder.order_number} updated.`);
      setSelectedOrder(null);
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Order status update blocked.');
    }
  };

  const handleRefundOrder = async () => {
    if (!selectedOrder || !refundReason.trim()) return;
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ refund_id: string }>(
        `/api/owner/orders/${selectedOrder.id}/refund`,
        {
          method: 'POST',
          body: { reason: refundReason.trim() },
        }
      );
      flashSuccess(`Razorpay refund initiated (${res.refund_id}).`);
      setRefundReason('');
      setSelectedOrder(null);
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Refund failed.');
    }
  };

  const handleCreateDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/api/owner/discounts', {
        method: 'POST',
        body: {
          ...discountForm,
          game_id: discountForm.game_id ? Number(discountForm.game_id) : null,
        },
      });
      flashSuccess(`Promo code ${discountForm.code.toUpperCase()} created.`);
      setDiscountForm({
        code: '',
        description: '',
        discount_type: 'percent',
        discount_value: 10,
        min_order_inr: 200,
        max_discount_inr: 150,
        game_id: '',
        usage_limit: 200,
        is_active: true,
      });
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create discount.');
    }
  };

  const handleToggleDiscount = async (d: Discount) => {
    try {
      await apiRequest(`/api/owner/discounts/${d.id}`, {
        method: 'PUT',
        body: {
          code: d.code,
          description: d.description,
          discount_type: d.discount_type,
          discount_value: d.discount_value,
          min_order_inr: d.min_order_inr,
          max_discount_inr: d.max_discount_inr,
          game_id: d.game_id,
          usage_limit: d.usage_limit,
          is_active: d.is_active === 0,
          expires_at: d.expires_at,
        },
      });
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update discount.');
    }
  };

  const handleDeleteDiscount = async (id: number) => {
    try {
      await apiRequest(`/api/owner/discounts/${id}`, { method: 'DELETE' });
      flashSuccess('Promo code deleted.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete discount.');
    }
  };

  const handleUpdateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    try {
      await apiRequest(`/api/owner/tickets/${selectedTicket.id}`, {
        method: 'PATCH',
        body: {
          status: ticketStatusEdit,
          admin_reply: ticketReplyEdit,
        },
      });
      flashSuccess(`Ticket ${selectedTicket.ticket_number} updated.`);
      setSelectedTicket(null);
      await loadAllOwnerData();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to update ticket.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/api/owner/settings', {
        method: 'PUT',
        body: settingsForm,
      });
      flashSuccess('Store & payment display settings saved.');
      await loadAllOwnerData();
      onStoreChanged();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save settings.');
    }
  };

  const filteredProducts =
    productFilterGameId === 'all'
      ? products
      : products.filter((p) => p.game_id === productFilterGameId);

  const filteredOrders = orders.filter((o) => {
    const matchesStatus = orderStatusFilter === 'all' || o.status === orderStatusFilter;
    const q = orderSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      o.order_number.toLowerCase().includes(q) ||
      o.player_id.toLowerCase().includes(q) ||
      o.customer_email.toLowerCase().includes(q) ||
      o.game_name.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  const NAV_ITEMS: Array<{ key: OwnerTab; label: string; icon: typeof BarChart3; count?: number }> = [
    { key: 'overview', label: 'Revenue & Reports', icon: BarChart3 },
    { key: 'orders', label: 'Orders', icon: ShoppingBag, count: orders.length },
    { key: 'games', label: 'Games & Logos', icon: Gamepad2, count: games.length },
    { key: 'products', label: 'Packages & Pricing', icon: Package, count: products.length },
    { key: 'discounts', label: 'Discounts', icon: Tag, count: discounts.length },
    { key: 'users', label: 'Users', icon: Users, count: users.length },
    { key: 'tickets', label: 'Support Desk', icon: LifeBuoy, count: analytics?.open_tickets },
    { key: 'settings', label: 'Settings & Gateway', icon: Settings },
  ];

  const maxDailyRev = Math.max(
    1,
    ...(analytics?.daily_revenue.map((d) => d.revenue_inr) || [1])
  );

  return (
    <div className="mx-auto max-w-[1380px] px-4 sm:px-6 py-8">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Sidebar Navigation (240px on desktop) */}
        <aside className="w-full lg:w-[248px] shrink-0 rounded-xl border border-white/[0.08] bg-[#0E111A] p-3">
          <div className="px-3 py-2.5 border-b border-white/[0.06] mb-2">
            <p className="font-display text-sm font-bold text-white">Owner Management</p>
            <p className="text-xs text-slate-400 truncate mt-0.5">{user.email}</p>
          </div>
          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs text-slate-400">
                Owner Console / {NAV_ITEMS.find((n) => n.key === tab)?.label}
              </p>
              <h1 className="mt-1 font-display text-2xl font-bold text-white">
                {NAV_ITEMS.find((n) => n.key === tab)?.label}
              </h1>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={loadAllOwnerData}
              className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#0E111A] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {feedback && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{feedback}</span>
            </div>
          )}

          {errorBanner && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
              {errorBanner}
            </div>
          )}

          {/* TAB 1: OVERVIEW & REVENUE REPORTS */}
          {tab === 'overview' && analytics && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5">
                  <p className="text-xs text-slate-400">Verified Paid Revenue</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    {formatINR(analytics.paid_revenue_inr)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Gross order value {formatINR(analytics.total_revenue_inr)}
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5">
                  <p className="text-xs text-slate-400">Orders & Fulfillment</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    {analytics.total_orders}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {analytics.pending_fulfillment_orders} awaiting manual fulfillment ·{' '}
                    {analytics.completed_orders} completed
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5">
                  <p className="text-xs text-slate-400">Registered Customers</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    {analytics.total_users}
                  </p>
                  <p className="mt-1 text-xs text-slate-500 tabular-nums">
                    {analytics.open_tickets} open support tickets
                  </p>
                </div>
                <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5">
                  <p className="text-xs text-slate-400">Refunded Total</p>
                  <p className="mt-2 font-mono text-2xl font-bold text-white tabular-nums">
                    {formatINR(analytics.refunded_amount_inr)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Gateway: {storeSettings?.razorpay_configured ? `Razorpay (${storeSettings.razorpay_mode})` : 'Unconfigured'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6">
                  <h2 className="font-display text-base font-bold text-white">
                    Daily Verified Revenue (INR)
                  </h2>
                  {analytics.daily_revenue.length === 0 ? (
                    <p className="mt-6 text-sm text-slate-400">
                      No order activity recorded yet. Daily verified INR revenue bars will populate
                      automatically as customers place orders.
                    </p>
                  ) : (
                    <div className="mt-6 flex items-end gap-3 h-48 pt-4 border-b border-white/[0.08]">
                      {analytics.daily_revenue.map((day) => {
                        const pct = Math.max(6, Math.round((day.revenue_inr / maxDailyRev) * 100));
                        return (
                          <div
                            key={day.date}
                            className="flex-1 flex flex-col items-center justify-end gap-2 h-full"
                          >
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {formatINR(day.revenue_inr)}
                            </span>
                            <div
                              style={{ height: `${pct}%` }}
                              className="w-full max-w-[36px] rounded-t bg-gradient-to-t from-blue-600 to-violet-500"
                              title={`${day.date}: ${formatINR(day.revenue_inr)} (${day.orders} orders)`}
                            />
                            <span className="font-mono text-[10px] text-slate-500">
                              {day.date.slice(5)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6">
                  <h2 className="font-display text-base font-bold text-white">
                    Revenue by Game
                  </h2>
                  {analytics.revenue_by_game.length === 0 ? (
                    <p className="mt-6 text-sm text-slate-400">
                      No orders have been recorded yet.
                    </p>
                  ) : (
                    <div className="mt-4 divide-y divide-white/[0.06] text-sm">
                      {analytics.revenue_by_game.map((row) => (
                        <div key={row.game_name} className="py-3 flex items-center justify-between">
                          <div>
                            <p className="font-medium text-white">{row.game_name}</p>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {row.orders} orders
                            </p>
                          </div>
                          <span className="font-mono font-semibold text-white tabular-nums">
                            {formatINR(row.revenue_inr)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: ORDERS & FULFILLMENT */}
          {tab === 'orders' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                <input
                  type="text"
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search Order ID, Player ID, email, or game..."
                  className="sm:w-80 rounded-lg border border-white/12 bg-[#0E111A] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0E111A] p-1 overflow-x-auto">
                  {(
                    [
                      'all',
                      'pending',
                      'payment_pending',
                      'paid',
                      'processing',
                      'completed',
                      'failed',
                      'refunded',
                    ] as const
                  ).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOrderStatusFilter(st)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium capitalize whitespace-nowrap cursor-pointer ${
                        orderStatusFilter === st
                          ? 'bg-blue-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {st.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              </div>

              {selectedOrder && (
                <div className="rounded-xl border border-blue-500/40 bg-[#101524] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">
                        Manage Order {selectedOrder.order_number}
                      </h2>
                      <p className="text-xs text-slate-400">
                        {selectedOrder.game_name} — {selectedOrder.product_name} · Player ID:{' '}
                        <span className="font-mono text-white">{selectedOrder.player_id}</span>
                        {selectedOrder.server_zone ? ` (Zone ${selectedOrder.server_zone})` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>

                  <p className="text-xs text-slate-400">
                    Payment record:{' '}
                    <span className="font-mono text-slate-200">
                      {selectedOrder.payment?.gateway_payment_id
                        ? `${selectedOrder.payment.gateway_payment_id} · ${selectedOrder.payment.status} (${selectedOrder.payment.verified_via || 'unverified'})`
                        : 'No verified Razorpay payment recorded (cannot be marked Paid/Completed)'}
                    </span>
                  </p>

                  <form
                    onSubmit={handleUpdateOrderStatus}
                    className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end"
                  >
                    <div className="md:col-span-4">
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Order Status
                      </label>
                      <select
                        value={editOrderStatus}
                        onChange={(e) => setEditOrderStatus(e.target.value as OrderStatus)}
                        className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-sm text-white"
                      >
                        <option value="pending">Pending</option>
                        <option value="payment_pending">Payment Pending</option>
                        <option value="paid">Paid (requires verified payment)</option>
                        <option value="processing">Processing (requires verified payment)</option>
                        <option value="completed">Completed (requires verified payment)</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                    </div>
                    <div className="md:col-span-6">
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Fulfillment / Customer Note
                      </label>
                      <input
                        type="text"
                        value={editFulfillmentNote}
                        onChange={(e) => setEditFulfillmentNote(e.target.value)}
                        placeholder="e.g. Delivered 520 Diamonds via UID verification"
                        className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-sm text-white"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <button
                        type="submit"
                        className="sengra-gradient-btn w-full rounded-lg py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        Update
                      </button>
                    </div>
                  </form>

                  {selectedOrder.payment?.status === 'captured' &&
                    selectedOrder.status !== 'refunded' && (
                      <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row gap-3 items-end">
                        <div className="flex-1 w-full">
                          <label className="block text-xs font-medium text-rose-300 mb-1">
                            Trigger Full Razorpay Refund ({formatINR(selectedOrder.total_inr)})
                          </label>
                          <input
                            type="text"
                            value={refundReason}
                            onChange={(e) => setRefundReason(e.target.value)}
                            placeholder="Reason for refund (e.g. Customer requested cancellation before delivery)"
                            className="w-full rounded-lg border border-rose-500/30 bg-[#07080D] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleRefundOrder}
                          className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer whitespace-nowrap"
                        >
                          Issue Razorpay Refund
                        </button>
                      </div>
                    )}
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0E111A]">
                {filteredOrders.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-400">
                    No orders match the current filter.
                  </div>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Order</th>
                        <th className="px-4 py-3 font-medium">Customer</th>
                        <th className="px-4 py-3 font-medium">Package & Player ID</th>
                        <th className="px-4 py-3 font-medium text-right">Total</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium text-right">Manage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredOrders.map((order) => {
                        const meta = getOrderStatusMeta(order.status);
                        return (
                          <tr key={order.id} className="hover:bg-white/[0.02]">
                            <td className="px-4 py-3 font-mono text-xs text-white whitespace-nowrap">
                              <div>{order.order_number}</div>
                              <div className="text-slate-500 mt-0.5">
                                {formatDateTime(order.created_at)}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="text-white font-medium">{order.customer_name}</div>
                              <div className="text-slate-400">{order.customer_email}</div>
                            </td>
                            <td className="px-4 py-3 text-xs">
                              <div className="text-white font-medium">
                                {order.game_name} — {order.product_name}
                              </div>
                              <div className="font-mono text-slate-400 mt-0.5">
                                ID: {order.player_id}
                                {order.server_zone ? ` · Zone ${order.server_zone}` : ''}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono text-sm font-semibold text-white text-right tabular-nums">
                              {formatINR(order.total_inr)}
                            </td>
                            <td className={`px-4 py-3 text-xs font-semibold ${meta.textClass}`}>
                              {meta.label}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOrder(order);
                                  setEditOrderStatus(order.status);
                                  setEditFulfillmentNote(order.fulfillment_note || '');
                                }}
                                className="rounded-md border border-white/12 px-3 py-1.5 text-xs font-semibold text-blue-300 hover:bg-white/[0.06] cursor-pointer"
                              >
                                Manage
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: GAMES & BANNERS */}
          {tab === 'games' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveGame}
                className="xl:col-span-5 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">
                    {editingGameId ? 'Edit Game' : 'Add New Game'}
                  </h2>
                  {editingGameId && (
                    <button
                      type="button"
                      onClick={() => setEditingGameId(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Full Title *</label>
                    <input
                      type="text"
                      required
                      value={gameForm.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGameForm((p) => ({
                          ...p,
                          name: val,
                          slug: editingGameId
                            ? p.slug
                            : val
                                .toLowerCase()
                                .replace(/[^a-z0-9]+/g, '-')
                                .replace(/^-|-$/g, ''),
                        }));
                      }}
                      placeholder="Valorant Points"
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Short Name *</label>
                    <input
                      type="text"
                      required
                      value={gameForm.short_name}
                      onChange={(e) => setGameForm((p) => ({ ...p, short_name: e.target.value }))}
                      placeholder="Valorant"
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">URL Slug *</label>
                    <input
                      type="text"
                      required
                      value={gameForm.slug}
                      onChange={(e) => setGameForm((p) => ({ ...p, slug: e.target.value }))}
                      placeholder="valorant-points"
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Currency Name *</label>
                    <input
                      type="text"
                      required
                      value={gameForm.currency_name}
                      onChange={(e) => setGameForm((p) => ({ ...p, currency_name: e.target.value }))}
                      placeholder="VP / Diamonds / UC"
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Category *</label>
                    <input
                      type="text"
                      required
                      value={gameForm.category}
                      onChange={(e) => setGameForm((p) => ({ ...p, category: e.target.value }))}
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Player ID Label *</label>
                    <input
                      type="text"
                      required
                      value={gameForm.player_id_label}
                      onChange={(e) =>
                        setGameForm((p) => ({ ...p, player_id_label: e.target.value }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Player ID Helper Hint *</label>
                  <input
                    type="text"
                    required
                    value={gameForm.player_id_hint}
                    onChange={(e) => setGameForm((p) => ({ ...p, player_id_hint: e.target.value }))}
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Description *</label>
                  <textarea
                    required
                    rows={3}
                    value={gameForm.description}
                    onChange={(e) => setGameForm((p) => ({ ...p, description: e.target.value }))}
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Official Logo URL (optional HTTPS or uploaded PNG/WebP)
                  </label>
                  <input
                    type="text"
                    value={gameForm.logo_url}
                    onChange={(e) => setGameForm((p) => ({ ...p, logo_url: e.target.value }))}
                    placeholder="/uploads/logo-... or https://..."
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                  />
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-300 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gameForm.requires_server_id}
                      onChange={(e) =>
                        setGameForm((p) => ({ ...p, requires_server_id: e.target.checked }))
                      }
                    />
                    <span>Requires Server/Zone ID</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={gameForm.is_active}
                      onChange={(e) => setGameForm((p) => ({ ...p, is_active: e.target.checked }))}
                    />
                    <span>Visible on Storefront</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="sengra-gradient-btn w-full inline-flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{editingGameId ? 'Save Changes' : 'Add Game'}</span>
                </button>
              </form>

              <div className="xl:col-span-7 space-y-3">
                <div className="rounded-xl border border-blue-500/20 bg-blue-500/[0.06] p-4 text-xs text-slate-300 leading-relaxed">
                  <p className="font-semibold text-white">Authorized Official Game Logos</p>
                  <p className="mt-1 text-slate-400">
                    Upload transparent PNG or WebP logos obtained from each publisher&apos;s official
                    brand or press portal. Logos are displayed at original aspect ratio without
                    cropping, stretching, or recoloring. Games without an uploaded logo show a clean
                    title placeholder.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-medium text-blue-300">
                    <a
                      href="https://www.garena.com"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 hover:text-blue-200"
                    >
                      Garena (Free Fire)
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://www.krafton.com"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 hover:text-blue-200"
                    >
                      KRAFTON (BGMI)
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://www.pubgmobile.com"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 hover:text-blue-200"
                    >
                      PUBG Mobile
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://en.moonton.com"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 hover:text-blue-200"
                    >
                      MOONTON (MLBB)
                      <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href="https://corp.roblox.com/press-kit/"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 hover:text-blue-200"
                    >
                      Roblox Press Kit
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                {games.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4"
                  >
                    <div className="shrink-0">
                      <GameLogo
                        logoUrl={g.logo_url}
                        name={g.name}
                        shortName={g.short_name}
                        currencyName={g.currency_name}
                        accentColor={g.accent_color}
                        variant="thumb"
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-slate-400">
                        {g.category} · {g.currency_name} ·{' '}
                        <span className={g.is_active ? 'text-emerald-400' : 'text-slate-500'}>
                          {g.is_active ? 'Active' : 'Hidden'}
                        </span>
                        {' · '}
                        <span className={g.logo_url ? 'text-blue-300' : 'text-slate-500'}>
                          {g.logo_url ? 'Logo uploaded' : 'Placeholder active'}
                        </span>
                      </p>
                      <h3 className="font-display text-base font-bold text-white truncate">
                        {g.name}
                      </h3>
                      <p className="text-xs font-mono text-slate-500">/{g.slug}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-600/10 px-2.5 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/20 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-blue-400" />
                        <span>Logo</span>
                        <input
                          type="file"
                          accept="image/png,image/webp,image/jpeg"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadLogo(g.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {g.logo_url && (
                        <button
                          type="button"
                          onClick={() => handleClearLogo(g.id)}
                          className="rounded-lg border border-white/12 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                        >
                          Clear Logo
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.06] cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-slate-400" />
                        <span>Banner</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadBanner(g.id, f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGameId(g.id);
                          setGameForm({
                            name: g.name,
                            short_name: g.short_name,
                            slug: g.slug,
                            category: g.category,
                            currency_name: g.currency_name,
                            publisher_note: g.publisher_note,
                            description: g.description,
                            banner_url: g.banner_url,
                            logo_url: g.logo_url || '',
                            accent_color: g.accent_color,
                            player_id_label: g.player_id_label,
                            player_id_hint: g.player_id_hint,
                            requires_server_id: g.requires_server_id === 1,
                            server_id_label: g.server_id_label || 'Server / Zone ID',
                            is_featured: g.is_featured === 1,
                            is_active: g.is_active === 1,
                            sort_order: g.sort_order,
                          });
                        }}
                        className="rounded-lg border border-white/12 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/[0.06] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${g.name}`}
                        onClick={() => handleDeleteGame(g.id)}
                        className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: PACKAGES & PRICING */}
          {tab === 'products' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveProduct}
                className="xl:col-span-4 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-white">
                    {editingProductId ? 'Edit Package & Price' : 'Add Top-Up Package'}
                  </h2>
                  {editingProductId && (
                    <button
                      type="button"
                      onClick={() => setEditingProductId(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Game *</label>
                  <select
                    value={productForm.game_id}
                    onChange={(e) =>
                      setProductForm((p) => ({ ...p, game_id: Number(e.target.value) }))
                    }
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                  >
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">Package Display Name *</label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. 520 Diamonds"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Base Qty *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={productForm.currency_amount}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, currency_amount: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Bonus Qty</label>
                    <input
                      type="number"
                      min={0}
                      value={productForm.bonus_amount}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, bonus_amount: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Selling Price (INR) *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={productForm.price_inr}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, price_inr: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Original MRP (INR)</label>
                    <input
                      type="number"
                      min={0}
                      value={productForm.original_price_inr}
                      onChange={(e) =>
                        setProductForm((p) => ({
                          ...p,
                          original_price_inr: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-300 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.is_popular}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, is_popular: e.target.checked }))
                      }
                    />
                    <span>Popular Offer</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.is_custom}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, is_custom: e.target.checked }))
                      }
                    />
                    <span>Custom Bundle</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={productForm.is_active}
                      onChange={(e) =>
                        setProductForm((p) => ({ ...p, is_active: e.target.checked }))
                      }
                    />
                    <span>Active</span>
                  </label>
                </div>

                <button
                  type="submit"
                  className="sengra-gradient-btn w-full rounded-lg py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  {editingProductId ? 'Update Package' : 'Create Package'}
                </button>
              </form>

              <div className="xl:col-span-8 space-y-4">
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => setProductFilterGameId('all')}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      productFilterGameId === 'all'
                        ? 'bg-blue-600 text-white'
                        : 'border border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    All Games ({products.length})
                  </button>
                  {games.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setProductFilterGameId(g.id)}
                      className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        productFilterGameId === g.id
                          ? 'bg-blue-600 text-white'
                          : 'border border-white/10 text-slate-400 hover:text-white'
                      }`}
                    >
                      {g.short_name}
                    </button>
                  ))}
                </div>

                <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0E111A]">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Game & Package</th>
                        <th className="px-4 py-3 font-medium text-right">Quantity</th>
                        <th className="px-4 py-3 font-medium text-right">Price (INR)</th>
                        <th className="px-4 py-3 font-medium">State</th>
                        <th className="px-4 py-3 font-medium text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-white/[0.02]">
                          <td className="px-4 py-3 text-xs">
                            <div className="text-white font-semibold">{p.name}</div>
                            <div className="text-slate-400">{p.game_name}</div>
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-300 text-right tabular-nums">
                            {p.currency_amount}
                            {p.bonus_amount > 0 ? `+${p.bonus_amount}` : ''}
                          </td>
                          <td className="px-4 py-3 font-mono text-sm font-semibold text-white text-right tabular-nums">
                            {formatINR(p.price_inr)}
                            {p.discount_percent > 0 && (
                              <span className="block text-[11px] text-emerald-400">
                                {p.discount_percent}% off
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className={p.is_active ? 'text-emerald-400' : 'text-slate-500'}>
                              {p.is_active ? 'Active' : 'Inactive'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProductId(p.id);
                                setProductForm({
                                  game_id: p.game_id,
                                  name: p.name,
                                  currency_amount: p.currency_amount,
                                  bonus_amount: p.bonus_amount,
                                  price_inr: p.price_inr,
                                  original_price_inr: p.original_price_inr || p.price_inr,
                                  discount_percent: p.discount_percent,
                                  is_popular: p.is_popular === 1,
                                  is_custom: p.is_custom === 1,
                                  is_active: p.is_active === 1,
                                  sort_order: p.sort_order,
                                });
                              }}
                              className="text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p.id)}
                              className="text-xs font-medium text-slate-400 hover:text-rose-400 cursor-pointer"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: DISCOUNTS */}
          {tab === 'discounts' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form
                onSubmit={handleCreateDiscount}
                className="xl:col-span-4 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-3.5"
              >
                <h2 className="font-display text-base font-bold text-white">Create Promo Code</h2>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    value={discountForm.code}
                    onChange={(e) =>
                      setDiscountForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                    }
                    placeholder="FESTIVE15"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Description *</label>
                  <input
                    type="text"
                    required
                    value={discountForm.description}
                    onChange={(e) =>
                      setDiscountForm((p) => ({ ...p, description: e.target.value }))
                    }
                    placeholder="15% off orders above ₹300"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Type</label>
                    <select
                      value={discountForm.discount_type}
                      onChange={(e) =>
                        setDiscountForm((p) => ({
                          ...p,
                          discount_type: e.target.value as 'percent' | 'flat',
                        }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                    >
                      <option value="percent">Percent (%)</option>
                      <option value="flat">Flat (INR)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Value *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={discountForm.discount_value}
                      onChange={(e) =>
                        setDiscountForm((p) => ({ ...p, discount_value: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Min Order (INR)</label>
                    <input
                      type="number"
                      min={0}
                      value={discountForm.min_order_inr}
                      onChange={(e) =>
                        setDiscountForm((p) => ({ ...p, min_order_inr: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Max Cap (INR)</label>
                    <input
                      type="number"
                      min={1}
                      value={discountForm.max_discount_inr}
                      onChange={(e) =>
                        setDiscountForm((p) => ({
                          ...p,
                          max_discount_inr: Number(e.target.value),
                        }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs font-mono text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Restrict to Game</label>
                  <select
                    value={discountForm.game_id}
                    onChange={(e) => setDiscountForm((p) => ({ ...p, game_id: e.target.value }))}
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                  >
                    <option value="">All Games</option>
                    {games.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="sengra-gradient-btn w-full rounded-lg py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Create Promo Code
                </button>
              </form>

              <div className="xl:col-span-8 space-y-3">
                {discounts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-base font-bold text-blue-400">{d.code}</span>
                        <span
                          className={`text-xs font-semibold ${
                            d.is_active ? 'text-emerald-400' : 'text-slate-500'
                          }`}
                        >
                          {d.is_active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-300">{d.description}</p>
                      <p className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
                        {d.discount_type === 'percent'
                          ? `${d.discount_value}% off`
                          : `Flat ${formatINR(d.discount_value)}`}{' '}
                        · Min {formatINR(d.min_order_inr)} · Used {d.used_count}
                        {d.usage_limit ? `/${d.usage_limit}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleDiscount(d)}
                        className="rounded-lg border border-white/12 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/[0.06] cursor-pointer"
                      >
                        {d.is_active ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteDiscount(d.id)}
                        className="rounded-lg border border-white/10 p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 6: USERS */}
          {tab === 'users' && (
            <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0E111A]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Email & Phone</th>
                    <th className="px-4 py-3 font-medium">Role</th>
                    <th className="px-4 py-3 font-medium text-right">Orders</th>
                    <th className="px-4 py-3 font-medium text-right">Verified Spend</th>
                    <th className="px-4 py-3 font-medium">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-white/[0.02]">
                      <td className="px-4 py-3 font-medium text-white">{u.name}</td>
                      <td className="px-4 py-3 text-xs">
                        <div className="text-slate-200">{u.email}</div>
                        {u.phone && <div className="font-mono text-slate-500">{u.phone}</div>}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-blue-300">{u.role}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300 text-right tabular-nums">
                        {u.order_count}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-white text-right tabular-nums">
                        {formatINR(u.total_spent_inr)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {formatDateTime(u.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 7: CUSTOMER SUPPORT TICKETS */}
          {tab === 'tickets' && (
            <div className="space-y-4">
              {selectedTicket && (
                <form
                  onSubmit={handleUpdateTicket}
                  className="rounded-xl border border-blue-500/40 bg-[#101524] p-6 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-bold text-white">
                      Reply to {selectedTicket.ticket_number} — {selectedTicket.subject}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSelectedTicket(null)}
                      className="text-xs text-slate-400 hover:text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 bg-[#07080D] rounded-lg p-3.5 border border-white/[0.06]">
                    {selectedTicket.message}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-4">
                      <label className="block text-xs text-slate-300 mb-1">Ticket Status</label>
                      <select
                        value={ticketStatusEdit}
                        onChange={(e) => setTicketStatusEdit(e.target.value as TicketStatus)}
                        className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                    </div>
                    <div className="md:col-span-8">
                      <label className="block text-xs text-slate-300 mb-1">Owner Response</label>
                      <textarea
                        rows={3}
                        value={ticketReplyEdit}
                        onChange={(e) => setTicketReplyEdit(e.target.value)}
                        placeholder="Write your reply to the customer..."
                        className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="sengra-gradient-btn rounded-lg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    Save Response
                  </button>
                </form>
              )}

              {tickets.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-10 text-center text-sm text-slate-400">
                  No support tickets submitted yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {tickets.map((t) => {
                    const tMeta = getTicketStatusMeta(t.status);
                    return (
                      <div
                        key={t.id}
                        className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5 flex flex-col sm:flex-row items-start justify-between gap-4"
                      >
                        <div className="space-y-1">
                          <div className="text-xs font-mono text-slate-400">
                            {t.ticket_number} · {t.category}
                            {t.order_number ? ` · Order ${t.order_number}` : ''} ·{' '}
                            <span className={`font-semibold ${tMeta.textClass}`}>
                              {tMeta.label}
                            </span>
                          </div>
                          <h3 className="font-display text-base font-bold text-white">
                            {t.subject}
                          </h3>
                          <p className="text-xs text-slate-400">
                            From {t.name} ({t.email}) · {formatDateTime(t.created_at)}
                          </p>
                          <p className="text-sm text-slate-300 pt-1">{t.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTicket(t);
                            setTicketStatusEdit(t.status);
                            setTicketReplyEdit(t.admin_reply || '');
                          }}
                          className="rounded-lg border border-white/12 px-3.5 py-2 text-xs font-semibold text-blue-300 hover:bg-white/[0.06] shrink-0 cursor-pointer"
                        >
                          Respond
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 8: SETTINGS & PAYMENT GATEWAY */}
          {tab === 'settings' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveSettings}
                className="xl:col-span-7 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-bold text-white">
                  Storefront & Support Configuration
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">
                      WhatsApp Support Number (digits with country code)
                    </label>
                    <input
                      type="text"
                      required
                      value={settingsForm.whatsapp_number}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, whatsapp_number: e.target.value }))
                      }
                      placeholder="919876543210"
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1.5">Support Email</label>
                    <input
                      type="email"
                      required
                      value={settingsForm.support_email}
                      onChange={(e) =>
                        setSettingsForm((p) => ({ ...p, support_email: e.target.value }))
                      }
                      className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">
                    Default WhatsApp Pre-filled Message
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsForm.whatsapp_message}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, whatsapp_message: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">
                    Manual Fulfillment Notice (displayed on hero & support)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={settingsForm.fulfillment_notice}
                    onChange={(e) =>
                      setSettingsForm((p) => ({ ...p, fulfillment_notice: e.target.value }))
                    }
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-2">
                    Enabled Razorpay Payment Methods
                  </label>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-200">
                    {['UPI', 'Cards', 'Net Banking', 'Wallets'].map((method) => {
                      const checked = settingsForm.enabled_payment_methods.includes(method);
                      return (
                        <label key={method} className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setSettingsForm((p) => {
                                const next = e.target.checked
                                  ? [...p.enabled_payment_methods, method]
                                  : p.enabled_payment_methods.filter((m) => m !== method);
                                return {
                                  ...p,
                                  enabled_payment_methods: next.length > 0 ? next : [method],
                                };
                              });
                            }}
                          />
                          <span>{method}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  className="sengra-gradient-btn rounded-lg px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
                >
                  Save Settings
                </button>
              </form>

              <div className="xl:col-span-5 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4">
                <div className="flex items-center gap-2.5 text-white">
                  <CreditCard className="w-5 h-5 text-blue-400" />
                  <h2 className="font-display text-lg font-bold">Razorpay Gateway Status</h2>
                </div>

                <p className="text-xs leading-relaxed text-slate-400">
                  For PCI compliance and secret isolation, Razorpay API secrets are read strictly
                  from server environment variables and are never stored in browser storage or
                  editable through client forms.
                </p>

                {gatewayDiag && (
                  <div className="rounded-lg border border-white/[0.08] bg-[#07080D] p-4 space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Gateway Mode</span>
                      <span className="font-mono font-semibold uppercase text-white">
                        {gatewayDiag.mode}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">RAZORPAY_KEY_ID</span>
                      <span
                        className={
                          gatewayDiag.razorpay_key_id_set ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {gatewayDiag.razorpay_key_id_set ? 'Configured' : 'Not Set'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">RAZORPAY_KEY_SECRET</span>
                      <span
                        className={
                          gatewayDiag.razorpay_key_secret_set ? 'text-emerald-400' : 'text-amber-400'
                        }
                      >
                        {gatewayDiag.razorpay_key_secret_set ? 'Configured' : 'Not Set'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">RAZORPAY_WEBHOOK_SECRET</span>
                      <span
                        className={
                          gatewayDiag.razorpay_webhook_secret_set
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                        }
                      >
                        {gatewayDiag.razorpay_webhook_secret_set ? 'Configured' : 'Not Set'}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-white/[0.06]">
                      <span className="text-slate-400 block">Signed Webhook Endpoint</span>
                      <code className="text-blue-300 mt-1 block">
                        POST {gatewayDiag.webhook_endpoint}
                      </code>
                    </div>
                  </div>
                )}

                <div className="text-xs text-slate-400 space-y-1.5 leading-relaxed">
                  <p className="font-semibold text-slate-200">Activation Steps:</p>
                  <p>1. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in your server environment.</p>
                  <p>2. In Razorpay Dashboard → Webhooks, point to your live HTTPS domain + /api/webhooks/razorpay and subscribe to payment.captured, payment.authorized, order.paid, payment.failed, and refund.processed.</p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
