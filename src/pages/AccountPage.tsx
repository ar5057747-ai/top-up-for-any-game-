import {
  CheckCircle2,
  ExternalLink,
  KeyRound,
  LogOut,
  Plus,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import {
  formatDateTime,
  formatINR,
  getOrderStatusMeta,
  getTicketStatusMeta,
} from '../lib/format';
import type { Game, Order, SavedPlayerId, SupportTicket, User } from '../types';

interface AccountPageProps {
  user: User | null;
  games: Game[];
  onAuthSuccess: (token: string, user: User) => void;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
}

type AuthMode = 'login' | 'signup' | 'forgot' | 'reset';
type AccountTab = 'orders' | 'player_ids' | 'tickets' | 'settings';

export function AccountPage({
  user,
  games,
  onAuthSuccess,
  onUserUpdated,
  onLogout,
  onNavigate,
}: AccountPageProps) {
  // Unauthenticated state
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Authenticated state
  const [activeTab, setActiveTab] = useState<AccountTab>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [savedIds, setSavedIds] = useState<SavedPlayerId[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Add Saved Player ID state
  const [newGameId, setNewGameId] = useState<number>(games[0]?.id || 1);
  const [newLabel, setNewLabel] = useState('');
  const [newPlayerId, setNewPlayerId] = useState('');
  const [newServerZone, setNewServerZone] = useState('');
  const [savingId, setSavingId] = useState(false);
  const [accountMsg, setAccountMsg] = useState<string | null>(null);
  const [accountErr, setAccountErr] = useState<string | null>(null);

  // Profile & password settings
  const [editName, setEditName] = useState(user?.name || '');
  const [editPhone, setEditPhone] = useState(user?.phone || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (games.length > 0 && !games.some((g) => g.id === newGameId)) {
      setNewGameId(games[0].id);
    }
  }, [games, newGameId]);

  useEffect(() => {
    if (!user) return;
    setEditName(user.name);
    setEditPhone(user.phone || '');
    setLoadingData(true);
    Promise.all([
      apiRequest<{ orders: Order[] }>('/api/account/orders'),
      apiRequest<{ player_ids: SavedPlayerId[] }>('/api/account/player-ids'),
      apiRequest<{ tickets: SupportTicket[] }>('/api/account/tickets'),
    ])
      .then(([o, p, t]) => {
        setOrders(o.orders);
        setSavedIds(p.player_ids);
        setTickets(t.tickets);
      })
      .catch(() => {})
      .finally(() => setLoadingData(false));
  }, [user]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);
    setAuthBusy(true);

    try {
      if (authMode === 'login') {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: { email, password },
        });
        onAuthSuccess(res.token, res.user);
      } else if (authMode === 'signup') {
        const res = await apiRequest<{ token: string; user: User }>('/api/auth/signup', {
          method: 'POST',
          body: { name, email, phone, password },
        });
        onAuthSuccess(res.token, res.user);
      } else if (authMode === 'forgot') {
        const res = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
          method: 'POST',
          body: { email },
        });
        setAuthNotice(res.message);
      } else if (authMode === 'reset') {
        const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
          method: 'POST',
          body: { token: resetToken, new_password: password },
        });
        setAuthNotice(res.message);
        setAuthMode('login');
        setPassword('');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAddPlayerId = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingId(true);
    setAccountErr(null);
    setAccountMsg(null);
    try {
      const res = await apiRequest<{ player_id: SavedPlayerId }>('/api/account/player-ids', {
        method: 'POST',
        body: {
          game_id: newGameId,
          label: newLabel,
          player_id: newPlayerId,
          server_zone: newServerZone,
        },
      });
      setSavedIds((prev) => [res.player_id, ...prev]);
      setNewLabel('');
      setNewPlayerId('');
      setNewServerZone('');
      setAccountMsg('Player ID saved to your account.');
    } catch (err) {
      setAccountErr(err instanceof Error ? err.message : 'Failed to save Player ID.');
    } finally {
      setSavingId(false);
    }
  };

  const handleDeletePlayerId = async (id: number) => {
    try {
      await apiRequest(`/api/account/player-ids/${id}`, { method: 'DELETE' });
      setSavedIds((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setAccountErr(err instanceof Error ? err.message : 'Could not delete Player ID.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountErr(null);
    setAccountMsg(null);
    try {
      const res = await apiRequest<{ user: User }>('/api/account/profile', {
        method: 'PATCH',
        body: { name: editName, phone: editPhone },
      });
      onUserUpdated(res.user);
      setAccountMsg('Profile updated.');
    } catch (err) {
      setAccountErr(err instanceof Error ? err.message : 'Could not update profile.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountErr(null);
    setAccountMsg(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/account/password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setAccountMsg(res.message);
    } catch (err) {
      setAccountErr(err instanceof Error ? err.message : 'Could not change password.');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-[480px] px-4 sm:px-6 py-12 sm:py-16">
        <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-white">
            {authMode === 'login' && 'Sign In to SENGRA TOP-UP'}
            {authMode === 'signup' && 'Create Your Account'}
            {authMode === 'forgot' && 'Reset Your Password'}
            {authMode === 'reset' && 'Enter Reset Token'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            {authMode === 'login' &&
              'Access your order history, saved Player IDs, and support tickets.'}
            {authMode === 'signup' &&
              'Save Player IDs for faster top-ups and track every INR order in one place.'}
            {authMode === 'forgot' &&
              'Request a secure 30-minute password recovery token for your account email.'}
            {authMode === 'reset' && 'Provide your recovery token and choose a new password.'}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg border border-white/[0.08] bg-[#07080D] p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
                setAuthNotice(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                authMode === 'login' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError(null);
                setAuthNotice(null);
              }}
              className={`rounded-md py-2 text-xs font-semibold transition-colors cursor-pointer ${
                authMode === 'signup' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Sign Up
            </button>
          </div>

          {authError && (
            <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {authError}
            </div>
          )}
          {authNotice && (
            <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              {authNotice}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="mt-5 space-y-4">
            {authMode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Name *
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Aarav Sharma"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {authMode !== 'reset' && (
              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Email Address *
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="player@example.com"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {authMode === 'signup' && (
              <div>
                <label htmlFor="auth-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Phone / WhatsApp (Optional)
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {authMode === 'reset' && (
              <div>
                <label htmlFor="auth-token" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Reset Token *
                </label>
                <input
                  id="auth-token"
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste your recovery token"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            {authMode !== 'forgot' && (
              <div>
                <label htmlFor="auth-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                  {authMode === 'reset' ? 'New Password (min 8 chars) *' : 'Password *'}
                </label>
                <input
                  id="auth-pass"
                  type="password"
                  required
                  minLength={authMode === 'login' ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="sengra-gradient-btn w-full rounded-lg py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {authBusy
                ? 'Please wait...'
                : authMode === 'login'
                  ? 'Sign In'
                  : authMode === 'signup'
                    ? 'Create Account'
                    : authMode === 'forgot'
                      ? 'Request Password Reset'
                      : 'Update Password'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            {authMode === 'login' ? (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('forgot');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="hover:text-white cursor-pointer"
              >
                Forgot password?
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className="hover:text-white cursor-pointer"
              >
                Back to Sign In
              </button>
            )}

            {authMode === 'forgot' && (
              <button
                type="button"
                onClick={() => setAuthMode('reset')}
                className="text-blue-400 hover:text-blue-300 cursor-pointer"
              >
                Have a reset token?
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const selectedNewGame = games.find((g) => g.id === newGameId);

  return (
    <div className="mx-auto max-w-[1120px] px-4 sm:px-6 py-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.08]">
        <div>
          <p className="text-xs text-slate-400">
            {user.role === 'owner' ? 'Owner Account' : 'Player Account'} · Joined{' '}
            {formatDateTime(user.created_at)}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl font-bold text-white">
            {user.name}
          </h1>
          <p className="text-sm text-slate-400">{user.email}</p>
        </div>

        <div className="flex items-center gap-3">
          {user.role === 'owner' && (
            <button
              type="button"
              onClick={() => onNavigate('/owner')}
              className="sengra-gradient-btn rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Open Owner Dashboard
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 rounded-lg border border-white/12 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/[0.06] hover:text-white cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0E111A] p-1 overflow-x-auto w-fit">
        {(
          [
            { key: 'orders', label: `Order History (${orders.length})` },
            { key: 'player_ids', label: `Saved Player IDs (${savedIds.length})` },
            { key: 'tickets', label: `Support Tickets (${tickets.length})` },
            { key: 'settings', label: 'Account Settings' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setActiveTab(tab.key);
              setAccountMsg(null);
              setAccountErr(null);
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === tab.key
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {accountMsg && (
        <div className="mt-5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{accountMsg}</span>
        </div>
      )}
      {accountErr && (
        <div className="mt-5 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
          {accountErr}
        </div>
      )}

      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <div className="mt-6">
          {loadingData ? (
            <div className="h-40 rounded-xl bg-white/[0.04] animate-pulse" />
          ) : orders.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-10 text-center">
              <p className="font-display text-lg font-semibold text-white">No orders yet</p>
              <p className="mt-1.5 text-sm text-slate-400">
                Your game top-up orders and Razorpay payment receipts will appear here.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="sengra-gradient-btn mt-5 rounded-lg px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
              >
                Browse Games
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0E111A]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] text-xs text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Order ID</th>
                    <th className="px-4 py-3 font-medium">Game & Package</th>
                    <th className="px-4 py-3 font-medium">Player ID</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {orders.map((order) => {
                    const meta = getOrderStatusMeta(order.status);
                    return (
                      <tr key={order.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3.5 font-mono text-xs text-white whitespace-nowrap">
                          <div>{order.order_number}</div>
                          <div className="text-slate-500 mt-0.5">
                            {formatDateTime(order.created_at)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-white">{order.game_name}</div>
                          <div className="text-xs text-slate-400">{order.product_name}</div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-300">
                          {order.player_id}
                          {order.server_zone ? ` (${order.server_zone})` : ''}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-sm font-semibold text-white text-right tabular-nums">
                          {formatINR(order.total_inr)}
                        </td>
                        <td className={`px-4 py-3.5 text-xs font-semibold ${meta.textClass}`}>
                          {meta.label}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(`/track/${encodeURIComponent(order.order_number)}`)
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
                          >
                            <span>Track</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Saved Player IDs Tab */}
      {activeTab === 'player_ids' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5">
            <form
              onSubmit={handleAddPlayerId}
              className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">Save a Player ID</h2>
              <div>
                <label htmlFor="save-game" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Game
                </label>
                <select
                  id="save-game"
                  value={newGameId}
                  onChange={(e) => setNewGameId(Number(e.target.value))}
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                >
                  {games.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="save-label" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Profile Label *
                </label>
                <input
                  id="save-label"
                  type="text"
                  required
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. Main Ranked Account"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="save-uid" className="block text-xs font-medium text-slate-300 mb-1.5">
                  {selectedNewGame?.player_id_label || 'Player ID'} *
                </label>
                <input
                  id="save-uid"
                  type="text"
                  required
                  value={newPlayerId}
                  onChange={(e) => setNewPlayerId(e.target.value)}
                  placeholder="Enter ID / Username"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
              {selectedNewGame?.requires_server_id === 1 && (
                <div>
                  <label htmlFor="save-zone" className="block text-xs font-medium text-slate-300 mb-1.5">
                    {selectedNewGame.server_id_label || 'Server / Zone ID'}
                  </label>
                  <input
                    id="save-zone"
                    type="text"
                    value={newServerZone}
                    onChange={(e) => setNewServerZone(e.target.value)}
                    placeholder="e.g. 1234"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={savingId}
                className="sengra-gradient-btn w-full inline-flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{savingId ? 'Saving...' : 'Save Player ID'}</span>
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {savedIds.length === 0 ? (
              <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-8 text-sm text-slate-400">
                You have no saved Player IDs yet. Add your frequent game accounts to auto-fill
                during checkout.
              </div>
            ) : (
              savedIds.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5 flex items-center justify-between gap-4"
                >
                  <div>
                    <p className="text-xs text-blue-400">{item.game_name}</p>
                    <p className="mt-0.5 font-display text-base font-semibold text-white">
                      {item.label}
                    </p>
                    <p className="mt-1 font-mono text-sm text-slate-300">
                      ID: {item.player_id}
                      {item.server_zone ? ` · Zone: ${item.server_zone}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/game/${item.game_slug}`)}
                      className="rounded-lg border border-white/12 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.06] cursor-pointer"
                    >
                      Top Up
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.label}`}
                      onClick={() => handleDeletePlayerId(item.id)}
                      className="rounded-lg border border-white/10 p-2 text-slate-400 hover:text-rose-400 hover:border-rose-500/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tickets Tab */}
      {activeTab === 'tickets' && (
        <div className="mt-6 space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('/support')}
              className="sengra-gradient-btn rounded-lg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              New Support Ticket
            </button>
          </div>
          {tickets.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-8 text-center text-sm text-slate-400">
              No support tickets submitted under your account.
            </div>
          ) : (
            tickets.map((ticket) => {
              const tMeta = getTicketStatusMeta(ticket.status);
              return (
                <div
                  key={ticket.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs text-slate-400 font-mono">
                      {ticket.ticket_number} · {ticket.category}
                      {ticket.order_number ? ` · Order ${ticket.order_number}` : ''}
                    </div>
                    <span className={`text-xs font-semibold ${tMeta.textClass}`}>
                      {tMeta.label}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-white">
                    {ticket.subject}
                  </h3>
                  <p className="text-sm text-slate-300">{ticket.message}</p>
                  {ticket.admin_reply && (
                    <div className="rounded-lg border border-blue-500/20 bg-blue-500/10 p-4 text-xs text-slate-200">
                      <p className="font-semibold text-blue-300 mb-1">Support Desk Response</p>
                      <p className="leading-relaxed">{ticket.admin_reply}</p>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Account Settings Tab */}
      {activeTab === 'settings' && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-white font-display text-lg font-bold">
              <UserIcon className="w-5 h-5 text-blue-400" />
              <h2>Profile Information</h2>
            </div>
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-300 mb-1.5">
                Phone / WhatsApp
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="sengra-gradient-btn rounded-lg px-5 py-2.5 text-xs font-semibold text-white cursor-pointer"
            >
              Save Profile
            </button>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-white font-display text-lg font-bold">
              <KeyRound className="w-5 h-5 text-violet-400" />
              <h2>Change Password</h2>
            </div>
            <div>
              <label htmlFor="cur-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                Current Password
              </label>
              <input
                id="cur-pass"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="new-pass" className="block text-xs font-medium text-slate-300 mb-1.5">
                New Password (minimum 8 characters)
              </label>
              <input
                id="new-pass"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg border border-white/15 bg-white/[0.05] px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/[0.1] cursor-pointer"
            >
              Update Password
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
