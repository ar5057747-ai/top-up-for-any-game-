import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Search,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import { GameArt } from '../components/GameArt';
import { GameLogo } from '../components/GameLogo';
import { formatDateTime, formatINR, getOrderStatusMeta } from '../lib/format';
import type {
  CustomerReview,
  Discount,
  Game,
  Product,
  PublicRecentOrder,
  PublicSettings,
} from '../types';

const HERO_IMAGE = '/src/assets/images/hero_sengra_esports_1797652552544.jpg';

const FAQ_ITEMS = [
  {
    q: 'How does SENGRA TOP-UP deliver my Diamonds, UC, or Robux?',
    a: 'After your INR payment is verified server-side through Razorpay, your order enters our manual fulfillment queue. Our operations desk verifies your Player ID / Zone ID and processes the top-up manually, updating your order status from Paid to Processing and Completed.',
  },
  {
    q: 'Which payment methods are supported?',
    a: 'When Razorpay is configured, checkout supports UPI (GPay, PhonePe, Paytm, BHIM), Debit & Credit Cards, Net Banking, and Wallets in INR. SENGRA TOP-UP never collects or stores your card numbers, CVV, or UPI PINs.',
  },
  {
    q: 'When is an order marked as Paid?',
    a: 'An order is only marked Paid after server-side HMAC cryptographic verification and confirmation from Razorpay (via callback verification or signed webhook). Unpaid or abandoned checkouts remain Pending or Failed.',
  },
  {
    q: 'What if I entered the wrong Player ID?',
    a: 'Contact support immediately with your Order ID via our Support Ticket Desk or WhatsApp before fulfillment begins. Once currency has been delivered to a supplied Player ID, top-ups cannot be reversed.',
  },
  {
    q: 'How can I track my order status?',
    a: 'Visit the Track Order page and enter your SENGRA Order ID (e.g., SNG-20261218-XXXXXX) along with your email address or Player ID, or sign in to view your full order history.',
  },
];

interface HomePageProps {
  games: Game[];
  popularProducts: Product[];
  discounts: Discount[];
  recentOrders: PublicRecentOrder[];
  reviews: CustomerReview[];
  settings: PublicSettings | null;
  onNavigate: (path: string) => void;
}

export function HomePage({
  games,
  popularProducts,
  discounts,
  recentOrders,
  reviews,
  settings,
  onNavigate,
}: HomePageProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [quickTrackId, setQuickTrackId] = useState('');

  const categories = ['All', ...Array.from(new Set(games.map((g) => g.category)))];

  const filteredGames = games.filter((g) => {
    const matchesCat = selectedCategory === 'All' || g.category === selectedCategory;
    const matchesQuery =
      !searchQuery.trim() ||
      g.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      g.currency_name.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleQuickTrack = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickTrackId.trim();
    if (cleaned) {
      onNavigate(`/track/${encodeURIComponent(cleaned)}`);
    } else {
      onNavigate('/track');
    }
  };

  return (
    <div>
      {/* Hero Section — 2-column stretch split with single focal anchor */}
      <section className="relative overflow-hidden border-b border-white/[0.06] sengra-hero-glow">
        <div className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-10 pb-14 lg:pt-16 lg:pb-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-xs font-medium tracking-wide text-blue-400">
                  SENGRA TOP-UP · INR Gaming Recharge Desk
                </p>
                <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-[3.35rem] font-bold leading-[1.08] tracking-tight text-white text-balance">
                  Precision game top-ups in INR, verified end to end.
                </h1>
                <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300">
                  Recharge Free Fire Diamonds, BGMI UC, PUBG Mobile UC, Mobile Legends Diamonds, and
                  Roblox Robux with transparent INR pricing, server-verified Razorpay checkout, and
                  manual order fulfillment you can track at every step.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('games');
                      el?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="sengra-gradient-btn inline-flex items-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <span>Browse Games</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onNavigate('/track')}
                    className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.03] px-5 py-3 text-sm font-semibold text-slate-200 hover:bg-white/[0.08] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Track an Order</span>
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleQuickTrack}
                className="mt-10 pt-6 border-t border-white/[0.08] flex flex-col sm:flex-row gap-3 max-w-lg"
              >
                <label htmlFor="hero-track-order" className="sr-only">
                  Enter Order ID to track
                </label>
                <input
                  id="hero-track-order"
                  type="text"
                  value={quickTrackId}
                  onChange={(e) => setQuickTrackId(e.target.value)}
                  placeholder="Enter Order ID (e.g. SNG-20261218-A1B2C3)"
                  className="flex-1 rounded-lg border border-white/12 bg-[#0E111A] px-4 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-white/15 bg-[#151A28] px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-[#1C2236] transition-colors whitespace-nowrap cursor-pointer"
                >
                  Check Status
                </button>
              </form>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] sm:min-h-[360px] overflow-hidden rounded-xl border border-white/[0.09] bg-[#0E111A]">
                <GameArt
                  src={HERO_IMAGE}
                  alt="SENGRA TOP-UP obsidian esports gaming desk with blue and violet lighting"
                  title="SENGRA TOP-UP"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#07080D]/90 via-[#07080D]/25 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <p className="text-xs font-medium text-blue-300">
                    Manual Verified Fulfillment · Zero Card Storage
                  </p>
                  <p className="mt-1.5 font-display text-lg font-semibold text-white">
                    {settings?.fulfillment_notice ||
                      'Orders are verified via Razorpay and fulfilled manually by our operations team.'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column store capability strip below hero split */}
          <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-px overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.08]">
            <div className="bg-[#0B0E17] p-5">
              <p className="text-xs text-slate-400">Supported Titles</p>
              <p className="mt-1 font-display text-2xl font-bold text-white tabular-nums">
                {games.length} Games
              </p>
              <p className="mt-1 text-xs text-slate-500">Configurable catalog in INR</p>
            </div>
            <div className="bg-[#0B0E17] p-5">
              <p className="text-xs text-slate-400">Payment Gateway</p>
              <p className="mt-1 font-display text-2xl font-bold text-white">Razorpay INR</p>
              <p className="mt-1 text-xs text-slate-500">UPI · Cards · Net Banking</p>
            </div>
            <div className="bg-[#0B0E17] p-5">
              <p className="text-xs text-slate-400">Verification</p>
              <p className="mt-1 font-display text-2xl font-bold text-white">HMAC Signed</p>
              <p className="mt-1 text-xs text-slate-500">Server & webhook confirmed</p>
            </div>
            <div className="bg-[#0B0E17] p-5">
              <p className="text-xs text-slate-400">Fulfillment Mode</p>
              <p className="mt-1 font-display text-2xl font-bold text-white">Manual Desk</p>
              <p className="mt-1 text-xs text-slate-500">7-stage live order tracking</p>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Games Catalog */}
      <section id="games" className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Featured Games
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Select a title to view INR packages, apply discounts, and place your top-up order.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search games..."
                aria-label="Search supported games"
                className="w-full sm:w-52 rounded-lg border border-white/10 bg-[#0E111A] pl-9 pr-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0E111A] p-1 overflow-x-auto">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredGames.length === 0 ? (
          <div className="mt-8 rounded-xl border border-white/[0.08] bg-[#0E111A] p-10 text-center">
            <p className="text-sm text-slate-300">No games match your current search filter.</p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All');
              }}
              className="mt-3 text-sm font-semibold text-blue-400 hover:text-blue-300 cursor-pointer"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredGames.map((game) => (
              <button
                key={game.id}
                type="button"
                onClick={() => onNavigate(`/game/${game.slug}`)}
                className="group text-left overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E111A] transition-transform duration-200 hover:-translate-y-0.5 hover:border-blue-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 cursor-pointer flex flex-col"
              >
                <div className="relative aspect-[16/10] w-full p-4 bg-[#070910] border-b border-white/[0.06]">
                  <GameLogo
                    logoUrl={game.logo_url}
                    name={game.name}
                    shortName={game.short_name}
                    currencyName={game.currency_name}
                    accentColor={game.accent_color}
                    variant="card"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>{game.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{game.currency_name}</span>
                      {game.product_count !== undefined && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{game.product_count} Packs</span>
                        </>
                      )}
                    </div>
                    <h3 className="mt-1.5 font-display text-lg font-bold text-white group-hover:text-blue-300 transition-colors">
                      {game.name}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-400 line-clamp-2 leading-relaxed">
                      {game.description}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between">
                    <span className="font-mono text-sm font-semibold text-white tabular-nums">
                      {game.min_price_inr ? `From ${formatINR(game.min_price_inr)}` : 'View Packages'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 group-hover:text-blue-300">
                      Top Up Now
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Popular Top-Up Offers & Special Discounts */}
      <section id="offers" className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Popular Top-Up Offers
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Frequently ordered bundles across our catalog. Click any package to proceed straight to checkout.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {popularProducts.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() =>
                    onNavigate(`/game/${product.game_slug}?product=${product.id}`)
                  }
                  className="group text-left rounded-xl border border-white/[0.08] bg-[#0E111A] p-5 hover:border-blue-500/40 transition-colors cursor-pointer flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-xs text-slate-400 truncate">
                      {product.game_name}
                      {product.discount_percent > 0 && (
                        <>
                          {' '}
                          <span aria-hidden="true">·</span>{' '}
                          <span className="text-emerald-400 font-medium">
                            Save {product.discount_percent}%
                          </span>
                        </>
                      )}
                    </p>
                    <p className="mt-1 font-display text-base font-semibold text-white truncate group-hover:text-blue-300 transition-colors">
                      {product.name}
                    </p>
                    <p className="mt-1 text-xs font-mono text-slate-500 tabular-nums">
                      {product.currency_amount.toLocaleString('en-IN')}
                      {product.bonus_amount > 0 ? ` + ${product.bonus_amount} Bonus` : ''}{' '}
                      {product.currency_name}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono text-lg font-bold text-white tabular-nums">
                      {formatINR(product.price_inr)}
                    </p>
                    {product.original_price_inr && product.original_price_inr > product.price_inr && (
                      <p className="font-mono text-xs text-slate-500 line-through tabular-nums">
                        {formatINR(product.original_price_inr)}
                      </p>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Special Discounts
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Active INR promo codes validated server-side at checkout.
            </p>

            <div className="mt-6 space-y-3">
              {discounts.length === 0 ? (
                <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 text-sm text-slate-400">
                  No active promo codes right now. Check back soon for seasonal offers.
                </div>
              ) : (
                discounts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-base font-bold text-blue-400 tracking-wide">
                        {d.code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(d.code)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-white/10 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors cursor-pointer"
                      >
                        {copiedCode === d.code ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="mt-2 text-sm text-slate-300 leading-relaxed">{d.description}</p>
                    <p className="mt-2 text-xs text-slate-500 tabular-nums">
                      Min order {formatINR(d.min_order_inr)} · {d.game_name || 'All Games'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Recent Orders & Customer Reviews */}
      <section className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          {/* Live Recent Orders from Database */}
          <div className="lg:col-span-5">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Recent Store Orders
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Real-time anonymized activity from our SQLite order ledger. No fabricated orders.
            </p>

            <div className="mt-6 rounded-xl border border-white/[0.08] bg-[#0E111A] divide-y divide-white/[0.06]">
              {recentOrders.length === 0 ? (
                <div className="p-6 text-sm text-slate-400">
                  <p className="font-medium text-slate-200">No orders placed yet</p>
                  <p className="mt-1.5 leading-relaxed">
                    Recent orders placed on SENGRA TOP-UP will appear here automatically with masked
                    Player IDs and verified statuses.
                  </p>
                </div>
              ) : (
                recentOrders.map((order) => {
                  const statusMeta = getOrderStatusMeta(order.status);
                  return (
                    <div
                      key={order.order_number}
                      className="p-4 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {order.game_name} — {order.product_name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400 font-mono">
                          {order.order_number} · ID {order.masked_player_id}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {formatDateTime(order.created_at)}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-sm font-semibold text-white tabular-nums">
                          {formatINR(order.total_inr)}
                        </p>
                        <p className={`mt-0.5 text-xs font-medium ${statusMeta.textClass}`}>
                          {statusMeta.label}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Customer Reviews */}
          <div className="lg:col-span-7">
            <h2 className="font-display text-2xl font-bold tracking-tight text-white">
              Player Reviews
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Feedback from competitive Indian mobile and sandbox players using SENGRA TOP-UP.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-4">
              {reviews.map((rev) => (
                <article
                  key={rev.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-base font-semibold text-white">
                        {rev.author_name}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {rev.role_tag} · {rev.game_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 text-amber-400" aria-label={`${rev.rating} out of 5 stars`}>
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-300">{rev.comment}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="mx-auto max-w-[1280px] px-4 sm:px-6 pt-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-4">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Frequently Asked Questions
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Clear answers on INR billing, Razorpay payment verification, and manual fulfillment
              timelines.
            </p>
            <div className="mt-6 flex items-start gap-3 text-xs text-slate-400">
              <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <span>
                Need help with an existing order? Open a support ticket with your Order ID and our
                desk will respond promptly.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/support')}
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.03] px-4 py-2 text-sm font-semibold text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <span>Contact Support</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-8 rounded-xl border border-white/[0.08] bg-[#0E111A] divide-y divide-white/[0.06]">
            {FAQ_ITEMS.map((item, index) => {
              const isOpen = openFaq === index;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : index)}
                    className="w-full flex items-center justify-between gap-4 px-6 py-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
                  >
                    <span className="font-display text-base font-semibold text-white">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-blue-400' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm leading-relaxed text-slate-300">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
