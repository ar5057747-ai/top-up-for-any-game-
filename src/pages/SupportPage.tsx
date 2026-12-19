import { CheckCircle2, Mail, MessageCircle, Send } from 'lucide-react';
import { useState } from 'react';
import { apiRequest } from '../lib/api';
import { buildWhatsAppUrl } from '../lib/format';
import type { PublicSettings, SupportTicket, User } from '../types';

interface SupportPageProps {
  initialOrderNumber?: string;
  user: User | null;
  settings: PublicSettings | null;
}

const CATEGORIES = [
  'Order Issue',
  'Payment Inquiry',
  'Wrong Player ID',
  'Refund Request',
  'General Support',
] as const;

export function SupportPage({ initialOrderNumber = '', user, settings }: SupportPageProps) {
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>(
    initialOrderNumber ? 'Order Issue' : 'General Support'
  );
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTicket, setCreatedTicket] = useState<SupportTicket | null>(null);

  const whatsappUrl = buildWhatsAppUrl(
    settings?.whatsapp_number || '919800000000',
    orderNumber
      ? `Hello SENGRA TOP-UP Support, I need assistance with order ${orderNumber}.`
      : settings?.whatsapp_message || 'Hello SENGRA TOP-UP Support, I need assistance.'
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ ticket: SupportTicket }>('/api/support/tickets', {
        method: 'POST',
        body: {
          name,
          email,
          order_number: orderNumber,
          category,
          subject,
          message,
        },
      });
      setCreatedTicket(res.ticket);
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit support ticket.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1120px] px-4 sm:px-6 py-10 sm:py-14">
      <div className="max-w-2xl">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Customer Support & Order Complaints
        </h1>
        <p className="mt-2.5 text-sm text-slate-400 leading-relaxed">
          Report order delays, payment inquiries, or Player ID corrections. Tickets are stored in
          our operations queue and answered directly by the SENGRA TOP-UP team.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7">
          {createdTicket ? (
            <div className="rounded-xl border border-emerald-500/30 bg-[#0E111A] p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-emerald-400">
                <CheckCircle2 className="w-5 h-5" />
                <h2 className="font-display text-lg font-bold text-white">
                  Support Ticket Created
                </h2>
              </div>
              <p className="text-sm text-slate-300">
                Your ticket reference is{' '}
                <span className="font-mono font-semibold text-white">
                  {createdTicket.ticket_number}
                </span>
                . Our support team will review your request and reply shortly.
              </p>
              <button
                type="button"
                onClick={() => setCreatedTicket(null)}
                className="rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white hover:bg-white/[0.08] cursor-pointer"
              >
                Submit Another Ticket
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-white">Open a Support Ticket</h2>

              {error && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sup-name" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Your Name *
                  </label>
                  <input
                    id="sup-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full name"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="sup-email" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Address *
                  </label>
                  <input
                    id="sup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sup-category" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Issue Category *
                  </label>
                  <select
                    id="sup-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white focus:border-blue-500 focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="sup-order" className="block text-xs font-medium text-slate-300 mb-1.5">
                    Order ID (Optional)
                  </label>
                  <input
                    id="sup-order"
                    type="text"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                    placeholder="SNG-20261218-XXXXXX"
                    className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sup-subject" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Subject *
                </label>
                <input
                  id="sup-subject"
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Brief summary of your request"
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sup-message" className="block text-xs font-medium text-slate-300 mb-1.5">
                  Details *
                </label>
                <textarea
                  id="sup-message"
                  required
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Include your Player ID, Razorpay payment reference (if any), and full details..."
                  className="w-full rounded-lg border border-white/12 bg-[#07080D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="sengra-gradient-btn inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Submitting...' : 'Submit Ticket'}</span>
              </button>
            </form>
          )}
        </div>

        <aside className="lg:col-span-5 space-y-5">
          <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6">
            <h2 className="font-display text-lg font-bold text-white">Direct WhatsApp Desk</h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              Need quick clarification on an active top-up order or manual fulfillment window? Reach
              our configured WhatsApp support desk directly.
            </p>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Open WhatsApp Support</span>
            </a>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 space-y-3 text-sm">
            <h2 className="font-display text-lg font-bold text-white">Support Channels</h2>
            <div className="flex items-center gap-2.5 text-slate-300">
              <Mail className="w-4 h-4 text-blue-400 shrink-0" />
              <span>{settings?.support_email || 'support@sengratopup.in'}</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-400 pt-2 border-t border-white/[0.06]">
              {settings?.fulfillment_notice ||
                'Orders are verified via Razorpay and fulfilled manually during active operations hours.'}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
