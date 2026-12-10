# AVIVFIT iOS (Capacitor) → TestFlight

Native shell is Capacitor 9 (`ios/`, bundle id `com.avivfit.app`, display name **AVIVFIT**, Hebrew development region, portrait only, iOS 16+).

You need a Mac with Xcode 26+ (Capacitor 9), an Apple Developer account, and App Store Connect access. This repo does **not** run macOS CI — archive/upload locally.

## 1. Configure the API base URL (build-time)

The web bundle reads `VITE_API_URL` at build time (`apps/web/src/api-base.ts`).

| Context | Value |
|---------|--------|
| PWA / Docker nginx | omit → defaults to `/api` (same origin) |
| Capacitor iOS | **required** absolute HTTPS API, e.g. `https://app.example.com/api` |
| Unset during `ios:sync` | empty placeholder (app will not hit a silent `/api`) |

```bash
# From repo root
export VITE_API_URL="https://app.YOUR_DOMAIN/api"
npm run ios:sync
```

Optional: put `VITE_API_URL=https://…` in a **local** `.env` / `.env.local` (never commit secrets; this value is not a secret but is environment-specific).

### API CORS / OTP from `capacitor://localhost`

Auth uses Bearer tokens in `localStorage` (works cross-origin). If you enable `AUTH_COOKIE=true`, the API sets `SameSite=None; Secure` when the request `Origin` is `capacitor:` / `ionic:`.

Allow the Capacitor origin on the API (comma-separated `WEB_ORIGIN`):

```bash
WEB_ORIGIN=https://app.YOUR_DOMAIN,capacitor://localhost
```

See `.env.example` / `.env.production.example`. Redeploy the API after changing origins.

## 2. Sync web → iOS & open Xcode

```bash
# Node 24+ required for @capacitor/cli@9 (web CI can stay on Node 22)
export VITE_API_URL="https://app.YOUR_DOMAIN/api"
npm install
npm run ios:sync    # builds @avivfit/web then `npx cap sync ios`
npm run ios:open    # opens ios/App/App.xcodeproj
```

Icons / splash: source files live in `assets/` (from `apps/web/public/icons`). Regenerate with:

```bash
npx capacitor-assets generate --ios \
  --iconBackgroundColor '#121417' \
  --iconBackgroundColorDark '#121417' \
  --splashBackgroundColor '#0B0D0F' \
  --splashBackgroundColorDark '#0B0D0F'
```

## 3. Signing (automatic)

In Xcode → target **App** → **Signing & Capabilities**:

- Team: your Apple Developer team
- Bundle Identifier: `com.avivfit.app`
- Automatically manage signing: **on**

Or from the CLI (team id from env, no secrets in repo):

```bash
export ASC_TEAM_ID="YOUR_TEAM_ID"          # 10-char Team ID
export ASC_BUNDLE_ID="com.avivfit.app"
```

## 4. Archive with Xcode (UI)

1. Scheme **App**, destination **Any iOS Device (arm64)**
2. **Product → Archive**
3. Organizer → **Distribute App** → **App Store Connect** → Upload  
4. Wait for processing, then enable the build in **TestFlight**

## 5. Archive + export with `xcodebuild`

```bash
cd ios/App

# Resolve SPM packages once in Xcode or:
xcodebuild -resolvePackageDependencies -project App.xcodeproj -scheme App

# Archive (automatic signing)
xcodebuild archive \
  -project App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$PWD/build/AVIVFIT.xcarchive" \
  DEVELOPMENT_TEAM="$ASC_TEAM_ID" \
  CODE_SIGN_STYLE=Automatic \
  PRODUCT_BUNDLE_IDENTIFIER=com.avivfit.app

# ExportOptions for App Store Connect (automatic signing)
cat > /tmp/AVIVFIT-ExportOptions.plist <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>method</key>
  <string>app-store-connect</string>
  <key>destination</key>
  <string>upload</string>
  <key>signingStyle</key>
  <string>automatic</string>
  <key>teamID</key>
  <string>${ASC_TEAM_ID}</string>
  <key>uploadSymbols</key>
  <true/>
  <key>manageAppVersionAndBuildNumber</key>
  <true/>
</dict>
</plist>
EOF

xcodebuild -exportArchive \
  -archivePath "$PWD/build/AVIVFIT.xcarchive" \
  -exportOptionsPlist /tmp/AVIVFIT-ExportOptions.plist \
  -exportPath "$PWD/build/export" \
  -allowProvisioningUpdates
```

`xcodebuild -exportArchive` with `method=app-store-connect` and `destination=upload` uploads to App Store Connect when you are signed in via Xcode / App Store Connect API key on the Mac. Alternatively distribute the `.ipa` from Organizer.

Bump `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` in the Xcode target (or `ios/App/App.xcodeproj/project.pbxproj`) before each store build.

## 6. Checklist before upload

- [ ] `VITE_API_URL` points at the HTTPS API you deployed
- [ ] API `WEB_ORIGIN` includes `capacitor://localhost`
- [ ] `ITSAppUsesNonExemptEncryption=false` present (Info.plist)
- [ ] `PrivacyInfo.xcprivacy` in the App target
- [ ] Portrait only; Hebrew `CFBundleDevelopmentRegion`
- [ ] No unused permission usage strings in Info.plist
- [ ] OTP login smoke-tested on a device/simulator against the remote API

## Scripts

| Script | Purpose |
|--------|---------|
| `npm run ios:sync` | `VITE_API_URL` → web build → `cap sync ios` |
| `npm run ios:open` | Open the Xcode project |
