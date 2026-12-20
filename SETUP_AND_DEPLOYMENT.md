# SENGRA TOP-UP — Deployment & Razorpay Backend Guide

## 1. Razorpay Backend Endpoints (Already Built & Secured)

All secret keys stay strictly on the server inside `process.env`. Only the public `key_id` is ever returned to the browser during checkout.

| Purpose | Method & Path | Security |
| --- | --- | --- |
| Gateway readiness check (non-secret) | `GET /api/payments/razorpay/status` | Public read-only status (`configured`, `mode`, `webhook_configured`, `key_id_public`) |
| Create Razorpay payment order | `POST /api/payments/razorpay/create-order` | Rate-limited, order ownership check (email/session/owner), duplicate-payment guard, server-calculated INR amount in paise |
| Verify payment after checkout | `POST /api/payments/razorpay/verify` | Strict regex validation, timing-safe HMAC-SHA256 signature verification, duplicate payment ID protection, direct server-to-server Razorpay Payments API fetch checking order ID, currency (`INR`), exact paise amount, and capture/authorization status |
| Razorpay webhook receiver | `POST /api/webhooks/razorpay` | Raw-body HMAC-SHA256 verification via `x-razorpay-signature` (mounted before `express.json()`), `503` if webhook secret is unset, `401` on invalid signature, replay/duplicate deduplication via `x-razorpay-event-id` stored in SQLite `webhook_events` |

Supported webhook events:
- `payment.captured`
- `payment.authorized`
- `order.paid`
- `payment.failed`
- `refund.processed`

## 2. Environment Variables Required on Your Host

Set these in your host's Secrets / Environment Variables panel (never commit real secrets to Git or frontend code):

```env
APP_URL="<YOUR_PUBLIC_BACKEND_BASE_URL>"
RAZORPAY_KEY_ID="<YOUR_RAZORPAY_KEY_ID>"
RAZORPAY_KEY_SECRET="<YOUR_RAZORPAY_KEY_SECRET>"
RAZORPAY_WEBHOOK_SECRET="<YOUR_GENERATED_WEBHOOK_SECRET>"

# Optional: if omitted, claim the owner account once via /owner
OWNER_EMAIL="<YOUR_OWNER_EMAIL>"
OWNER_PASSWORD="<STRONG_OWNER_PASSWORD>"

# Optional: only needed if frontend and backend run on different domains
ALLOWED_ORIGINS=""
VITE_API_BASE_URL=""
```

## 3. How to Deploy & Obtain Your Public URLs

### Option A — Deploy directly from Google AI Studio (Recommended for single-domain setup)
1. Click the **Publish** button in Google AI Studio.
2. In your deployment environment's **Secrets** panel, ensure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` are set.
3. Once deployment finishes, AI Studio will display your live HTTPS URL.
   - **Public Backend API Base URL**: copy that exact live HTTPS URL (without a trailing slash).
   - **Public Razorpay Webhook URL**: append `/api/webhooks/razorpay` to that exact live HTTPS URL.
4. Verify your live backend by opening `<YOUR_PUBLIC_BACKEND_BASE_URL>/api/payments/razorpay/status` in a browser — confirm `configured: true` and `webhook_configured: true`.

### Option B — Deploy to a Node.js Host (Cloud Run, Render, Railway, or VPS)
1. Build and start command:
   ```bash
   npm install
   npm run build
   NODE_ENV=production npm start
   ```
2. Mount a **persistent disk** at `/data` (for `data/sengra.db`) and `/uploads` (for uploaded game logos/banners) so records survive restarts/redeploys.
3. Set the environment variables from Section 2 in your host's dashboard.
4. After deployment, your host provides your live HTTPS URL:
   - **Public Backend API Base URL**: `<YOUR_HOST_HTTPS_URL>`
   - **Public Razorpay Webhook URL**: `<YOUR_HOST_HTTPS_URL>/api/webhooks/razorpay`

## 4. Webhook Secret Configuration (Razorpay Dashboard)

1. Generate a strong random secret (example command run locally):
   ```bash
   openssl rand -hex 32
   ```
2. Save that exact value as `RAZORPAY_WEBHOOK_SECRET` in your hosting environment secrets.
3. Log in to **Razorpay Dashboard → Settings → Webhooks → Add New Webhook**:
   - **Webhook URL**: `<YOUR_PUBLIC_BACKEND_BASE_URL>/api/webhooks/razorpay`
   - **Secret**: paste the exact same value you set in `RAZORPAY_WEBHOOK_SECRET`
   - **Active Events**: check `payment.captured`, `payment.authorized`, `order.paid`, `payment.failed`, and `refund.processed`
   - Save the webhook.
4. Keep **Test Mode** and **Live Mode** separate — each mode has its own API keys and webhook secret in Razorpay Dashboard.
5. Make sure to claim your owner account at `/owner` (or set `OWNER_EMAIL` and `OWNER_PASSWORD` secrets) before sharing the live link.
