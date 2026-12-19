# SENGRA TOP-UP — Setup & Deployment Guide

## 1. Architecture Overview

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (Vite)
- **Backend**: Express + TypeScript (`server.ts`)
- **Database**: Persistent SQLite via `better-sqlite3` (`data/sengra.db`, WAL mode, foreign keys enforced)
- **Payment Gateway**: Razorpay (server-side order creation, HMAC-SHA256 signature verification, signed raw-body webhook handler, refund API)
- **Fulfillment**: Transparent manual fulfillment workflow (no fabricated automatic publisher delivery claims)

## 2. Environment Variables

Copy `.env.example` to `.env` (or configure secrets in your hosting environment):

```env
APP_URL="https://your-domain.com"

# Razorpay Payment Gateway (Server-side only)
RAZORPAY_KEY_ID="rzp_test_xxxxxxxxxxxx"
RAZORPAY_KEY_SECRET="your_razorpay_key_secret"
RAZORPAY_WEBHOOK_SECRET="your_razorpay_webhook_secret"

# Optional Owner Credentials (if omitted, claim your Owner account once via /owner)
OWNER_EMAIL="owner@your-domain.com"
OWNER_PASSWORD="strong_owner_password_here"
```

## 3. Razorpay Configuration

1. Log in to the **Razorpay Dashboard** and switch to **Test Mode** (or **Live Mode** after KYC approval).
2. Generate API keys under **Settings → API Keys** and set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` on the server.
3. Configure a webhook under **Settings → Webhooks**:
   - **Webhook URL**: `https://your-domain.com/api/webhooks/razorpay`
   - **Secret**: Set the same secret in `RAZORPAY_WEBHOOK_SECRET`.
   - **Active Events**: `payment.captured`, `payment.failed`, `refund.processed`.
4. Never expose `RAZORPAY_KEY_SECRET` or `RAZORPAY_WEBHOOK_SECRET` to client code.

## 4. Owner Dashboard First-Run Setup

- Navigate to `/owner`.
- If `OWNER_EMAIL` and `OWNER_PASSWORD` are not configured in `.env`, the first-run setup form allows you to create the store owner account once (passwords are hashed with bcrypt, and the bootstrap route permanently locks afterward).
- From `/owner`, you can manage games, upload banners, edit INR package prices, track and fulfill paid orders, trigger Razorpay refunds, manage promo codes, reply to support tickets, and update your WhatsApp support number.

## 5. Build & Production Run

```bash
npm install
npm run build
NODE_ENV=production npm start
```
