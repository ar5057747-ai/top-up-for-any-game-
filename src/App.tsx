import { WifiOff } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { apiRequest, setAuthToken } from './lib/api';
import { AccountPage } from './pages/AccountPage';
import { GamePage } from './pages/GamePage';
import { HomePage } from './pages/HomePage';
import { LegalPage } from './pages/LegalPage';
import { OwnerDashboardPage } from './pages/OwnerDashboardPage';
import { SupportPage } from './pages/SupportPage';
import { TrackOrderPage } from './pages/TrackOrderPage';
import type {
  CustomerReview,
  Discount,
  Game,
  Product,
  PublicRecentOrder,
  PublicSettings,
  User,
} from './types';

interface BootstrapData {
  games: Game[];
  popular_products: Product[];
  discounts: Discount[];
  recent_orders: PublicRecentOrder[];
  reviews: CustomerReview[];
  settings: PublicSettings;
}

export function App() {
  const [route, setRoute] = useState<string>(() => window.location.pathname + window.location.search);
  const [user, setUser] = useState<User | null>(null);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await apiRequest<BootstrapData>('/api/bootstrap');
      setData(res);
      setBootError(null);
    } catch (err) {
      setBootError(
        err instanceof Error
          ? err.message
          : 'Unable to connect to SENGRA TOP-UP server. Check your internet connection.'
      );
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const handleOnline = () => {
      if (!data) {
        loadBootstrap();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [data, loadBootstrap]);

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((target: string) => {
    if (target.startsWith('/#')) {
      const anchor = target.slice(2);
      if (window.location.pathname !== '/') {
        window.history.pushState({}, '', '/');
        setRoute('/');
        setTimeout(() => {
          document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
        }, 80);
      } else {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }

    window.history.pushState({}, '', target);
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleAuthSuccess = (token: string, authedUser: User) => {
    setAuthToken(token);
    setUser(authedUser);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
  };

  const url = new URL(route, 'http://localhost');
  const pathname = url.pathname;
  const searchParams = url.searchParams;

  let content: React.ReactNode = null;

  if (bootError && !data) {
    content = (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
          <WifiOff className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-white">Connection Interrupted</h1>
        <p className="mt-2 text-sm text-slate-400 leading-relaxed">{bootError}</p>
        <button
          type="button"
          onClick={loadBootstrap}
          className="sengra-gradient-btn mt-6 min-h-[44px] rounded-lg px-6 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Retry Connection
        </button>
      </div>
    );
  } else if (pathname.startsWith('/game/')) {
    const slug = decodeURIComponent(pathname.slice('/game/'.length));
    const initialProductParam = searchParams.get('product');
    const initialProductId = initialProductParam ? Number(initialProductParam) : null;
    content = (
      <GamePage
        slug={slug}
        initialProductId={Number.isFinite(initialProductId) ? initialProductId : null}
        user={user}
        settings={data?.settings || null}
        onNavigate={navigate}
        onOrderCreated={loadBootstrap}
      />
    );
  } else if (pathname === '/track' || pathname.startsWith('/track/')) {
    const initialOrderNumber = pathname.startsWith('/track/')
      ? decodeURIComponent(pathname.slice('/track/'.length))
      : '';
    content = (
      <TrackOrderPage
        initialOrderNumber={initialOrderNumber}
        user={user}
        settings={data?.settings || null}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/account') {
    content = (
      <AccountPage
        user={user}
        games={data?.games || []}
        onAuthSuccess={handleAuthSuccess}
        onUserUpdated={setUser}
        onLogout={handleLogout}
        onNavigate={navigate}
      />
    );
  } else if (pathname === '/support') {
    content = (
      <SupportPage
        initialOrderNumber={searchParams.get('order') || ''}
        user={user}
        settings={data?.settings || null}
      />
    );
  } else if (pathname === '/owner') {
    content = (
      <OwnerDashboardPage
        user={user}
        onAuthSuccess={handleAuthSuccess}
        onLogout={handleLogout}
        onStoreChanged={loadBootstrap}
      />
    );
  } else if (pathname === '/legal/terms') {
    content = <LegalPage type="terms" onNavigate={navigate} />;
  } else if (pathname === '/legal/privacy') {
    content = <LegalPage type="privacy" onNavigate={navigate} />;
  } else if (pathname === '/legal/refund') {
    content = <LegalPage type="refund" onNavigate={navigate} />;
  } else {
    content = (
      <HomePage
        games={data?.games || []}
        popularProducts={data?.popular_products || []}
        discounts={data?.discounts || []}
        recentOrders={data?.recent_orders || []}
        reviews={data?.reviews || []}
        settings={data?.settings || null}
        onNavigate={navigate}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#07080D] text-[#F1F5F9]">
      <Header currentPath={pathname} user={user} onNavigate={navigate} />
      <main className="flex-1">{content}</main>
      <Footer settings={data?.settings || null} onNavigate={navigate} />
    </div>
  );
}

export default App;
