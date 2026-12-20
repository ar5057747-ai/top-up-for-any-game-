# SENGRA TOP-UP — App & Android APK Guide

SENGRA TOP-UP is now configured as **both** an installable **Progressive Web App (PWA)** and a **Capacitor 7 Android project** preserving all website features, game logo upload slots, SQLite backend, and hardened Razorpay payment verification.

## 1. Install Immediately as a Mobile App (PWA — Zero APK Needed)
1. Publish your app to a live HTTPS URL (using the **Publish** button in AI Studio).
2. Open the live URL on your phone (Chrome/Edge on Android, Safari on iPhone).
3. Tap **Install App** (in the mobile menu or footer) — or **Share → Add to Home Screen** on iOS.
4. SENGRA TOP-UP launches fullscreen (`standalone`) with its obsidian splash screen, mobile bottom navigation bar, offline warning banner, and home screen icon.

> **Security**: Offline caching strictly covers static shell assets only. All `/api/*` routes (authentication, orders, account data, owner dashboard) and `razorpay.com` checkout endpoints are enforced as `NetworkOnly` and are never cached.

## 2. Build a Native Android APK (Locally with Android Studio)
Because JDK, Gradle, and the Android SDK are not installed in this cloud workspace, the signed `.apk`/`.aab` binary must be compiled locally on your computer:

1. Download/clone this project and install dependencies:
   ```bash
   npm install
   ```
2. Point the mobile app to your live deployed backend URL before building:
   ```bash
   # Create .env (or set in shell) with your LIVE HTTPS backend URL:
   VITE_API_BASE_URL="https://YOUR-LIVE-BACKEND-URL"
   ```
   And add your live HTTPS origin to `ALLOWED_ORIGINS` on your backend host if needed.
3. Build the web bundle and sync Android assets:
   ```bash
   npm run cap:sync
   ```
4. Open the native project in Android Studio:
   ```bash
   npm run cap:open
   ```
5. In Android Studio: **Build → Build Bundle(s) / APK(s) → Build APK(s)** (for testing) or **Generate Signed Bundle / APK** (for Play Store / release).
