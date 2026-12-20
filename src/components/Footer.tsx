import { MessageCircle } from 'lucide-react';
import { buildWhatsAppUrl } from '../lib/format';
import type { PublicSettings } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  settings: PublicSettings | null;
  onNavigate: (path: string) => void;
}

export function Footer({ settings, onNavigate }: FooterProps) {
  const whatsappUrl = buildWhatsAppUrl(
    settings?.whatsapp_number || '919800000000',
    settings?.whatsapp_message || 'Hello SENGRA TOP-UP Support, I need assistance with my order.'
  );

  return (
    <footer className="border-t border-white/[0.08] bg-[#06070B] mt-20 pb-20 md:pb-0">
      <div className="mx-auto max-w-[1280px] px-4 sm:px-6 py-14">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 pb-10 border-b border-white/[0.06]">
          <div className="md:col-span-1">
            <div className="flex items-center gap-2.5 font-display text-lg font-bold text-white">
              <img
                src="/pwa-192x192.png"
                alt=""
                aria-hidden="true"
                className="h-7 w-7 rounded-md border border-white/10 object-cover"
              />
              <span>SENGRA TOP-UP</span>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Independent INR gaming top-up storefront with server-verified Razorpay checkout and
              transparent manual order fulfillment.
            </p>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              All game titles, trademarks, and virtual currency names belong to their respective
              owners. SENGRA TOP-UP operates as an independent recharge desk and does not claim
              official publisher affiliation.
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white">Catalog</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
              <li>
                <a
                  href="/game/free-fire-diamonds"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/game/free-fire-diamonds');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Free Fire Diamonds
                </a>
              </li>
              <li>
                <a
                  href="/game/bgmi-uc"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/game/bgmi-uc');
                  }}
                  className="hover:text-white transition-colors"
                >
                  BGMI UC
                </a>
              </li>
              <li>
                <a
                  href="/game/pubg-mobile-uc"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/game/pubg-mobile-uc');
                  }}
                  className="hover:text-white transition-colors"
                >
                  PUBG Mobile UC
                </a>
              </li>
              <li>
                <a
                  href="/game/mobile-legends-diamonds"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/game/mobile-legends-diamonds');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Mobile Legends Diamonds
                </a>
              </li>
              <li>
                <a
                  href="/game/roblox-robux"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/game/roblox-robux');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Roblox Robux
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white">Account & Help</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
              <li>
                <a
                  href="/track"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/track');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Track Your Order
                </a>
              </li>
              <li>
                <a
                  href="/account"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/account');
                  }}
                  className="hover:text-white transition-colors"
                >
                  User Account & Saved IDs
                </a>
              </li>
              <li>
                <a
                  href="/support"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/support');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Support Ticket Desk
                </a>
              </li>
              <li>
                <a
                  href="/owner"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/owner');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Owner Management
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-semibold text-white">Support & Policies</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-400">
              <li>
                <a
                  href="/legal/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/legal/terms');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Terms of Service
                </a>
              </li>
              <li>
                <a
                  href="/legal/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/legal/privacy');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Privacy Policy
                </a>
              </li>
              <li>
                <a
                  href="/legal/refund"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/legal/refund');
                  }}
                  className="hover:text-white transition-colors"
                >
                  Refund & Cancellation Policy
                </a>
              </li>
            </ul>

            <div className="mt-5 flex flex-col gap-2.5 items-start">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.03] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white transition-colors min-h-[40px]"
              >
                <MessageCircle className="w-4 h-4 text-emerald-400" />
                <span>WhatsApp Support</span>
              </a>
              <PWAInstallButton />
            </div>
            {settings?.support_email && (
              <p className="mt-2.5 text-xs text-slate-500">Email: {settings.support_email}</p>
            )}
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} SENGRA TOP-UP. All pricing in Indian Rupees (INR).</p>
          <p>
            Supported via Razorpay: {(settings?.enabled_payment_methods || ['UPI', 'Cards', 'Net Banking']).join(' · ')}
          </p>
        </div>
      </div>
    </footer>
  );
}
