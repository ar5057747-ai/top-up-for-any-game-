import { ArrowLeft } from 'lucide-react';

interface LegalPageProps {
  type: 'terms' | 'privacy' | 'refund';
  onNavigate: (path: string) => void;
}

export function LegalPage({ type, onNavigate }: LegalPageProps) {
  return (
    <div className="mx-auto max-w-[820px] px-4 sm:px-6 py-10 sm:py-14">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-400 hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Storefront</span>
      </button>

      <article className="mt-6 rounded-xl border border-white/[0.08] bg-[#0E111A] p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-slate-300">
        {type === 'terms' && (
          <>
            <h1 className="font-display text-3xl font-bold text-white">Terms of Service</h1>
            <p className="text-xs text-slate-500">Effective Date: 2026 · SENGRA TOP-UP</p>
            <p>
              SENGRA TOP-UP is an independent Indian Rupee (INR) digital top-up storefront providing
              manual game currency fulfillment services. We are not officially affiliated with,
              endorsed by, or sponsored by Garena, Krafton, Level Infinite, Moonton, or Roblox
              Corporation.
            </p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              1. Player ID Accuracy
            </h2>
            <p>
              Customers are solely responsible for supplying accurate Player IDs, Character IDs,
              Usernames, and Server Zone IDs prior to confirming checkout. Once a top-up has been
              manually fulfilled to the provided ID, digital currency transfers cannot be reversed.
            </p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              2. Payment Verification & Fulfillment
            </h2>
            <p>
              Orders are processed strictly after server-side Razorpay verification confirms
              captured INR funds. SENGRA TOP-UP reserves the right to cancel and refund any order
              that fails anti-fraud or payment integrity checks.
            </p>
          </>
        )}

        {type === 'privacy' && (
          <>
            <h1 className="font-display text-3xl font-bold text-white">Privacy Policy</h1>
            <p className="text-xs text-slate-500">Effective Date: 2026 · SENGRA TOP-UP</p>
            <p>
              We collect only the information required to process and track your game top-up orders:
              your name, email address, optional phone number, saved Player IDs, and support ticket
              correspondence.
            </p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              Zero Sensitive Payment Credential Storage
            </h2>
            <p>
              All UPI, Debit/Credit Card, and Net Banking inputs are collected directly by Razorpay
              over encrypted PCI-DSS compliant checkout sessions. SENGRA TOP-UP never receives,
              logs, or stores card numbers, CVV codes, or UPI PINs.
            </p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              Account & Password Security
            </h2>
            <p>
              Account passwords are salted and hashed with bcrypt before storage. Public order
              activity feeds automatically mask Player IDs and omit personal email addresses.
            </p>
          </>
        )}

        {type === 'refund' && (
          <>
            <h1 className="font-display text-3xl font-bold text-white">
              Refund & Cancellation Policy
            </h1>
            <p className="text-xs text-slate-500">Effective Date: 2026 · SENGRA TOP-UP</p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              1. Eligible Refunds
            </h2>
            <p>
              If a verified paid order cannot be fulfilled due to server maintenance, package
              unavailability, or cancellation requested prior to manual fulfillment starting, a full
              INR refund is initiated back to your original payment method through Razorpay.
            </p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              2. Non-Refundable Completed Deliveries
            </h2>
            <p>
              Once virtual currency (Diamonds, UC, or Robux) has been successfully delivered to the
              Player ID submitted in your order and marked Completed, the order is final and
              non-refundable.
            </p>
            <h2 className="font-display text-lg font-semibold text-white pt-2">
              3. Settlement Timeline
            </h2>
            <p>
              Approved Razorpay refunds typically settle to your UPI account, bank, or card within
              5 to 7 business days depending on your issuing bank.
            </p>
          </>
        )}
      </article>
    </div>
  );
}
