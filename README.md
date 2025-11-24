# 🛡️ Sankrypt Browser Extension

_A secure, zero-knowledge vault extension for autofilling and managing secrets directly in your browser._

Sankrypt Extension brings the power of the **Sankrypt Vault System** into your browser, allowing you to autofill passwords, access encrypted vault items, and manage your secrets without ever exposing raw data to the server.

Currently supported: **Firefox**
Coming soon: **Chrome, Edge, and Chromium-based browsers**

---

## ✨ Features

- **🔐 Zero-Knowledge Encryption** — All secrets stay encrypted until decrypted locally.
- **⚡ Autofill Support** — Securely fill login forms using locally decrypted vault items.
- **🔑 Master Key Integration** — Uses the same master key you generate from the main Sankrypt app.
- **📦 Vault Sync** — Pull encrypted vault items from the API and decrypt them locally.
- **📁 Category-aware Vault UI** — Browse secrets by category directly in the extension popup.
- **📱 Lightweight UI** — Simple, modern, responsive extension interface.
- **📝 Activity Awareness** — Extension uses your API token to fetch vaults without exposing passwords.

---

## 🖼️ Screenshots

### 🔐 Extension Popup – Login / Unlock

![Extension Screenshot 1](<./firefox-extension/screenshots/Screenshot%20(1).png>)
_Unlock the vault with your local master key — nothing is sent to the server._

---

### 🗂️ Vault View & Autofill Options

![Extension Screenshot 2](<./firefox-extension/screenshots/Screenshot%20(2).png>)
_&_
![Extension Screenshot 2](<./firefox-extension/screenshots/Screenshot%20(3).png>)
_View vault items and autofill credentials directly on supported websites._

---

## 🧠 How the Extension Works

### 🛡️ 1. Local Encryption & Decryption

The extension never stores or transmits plain credentials.
It performs:

- Local AES decryption using your **master key**
- Temporary in-memory usage only
- Immediate cleanup after popup closes or timeout

No sensitive data is stored in Firefox storage, localStorage, or IndexedDB.

### 🔑 2. Authentication

The extension uses:

- Your **auth_key_hash** to authenticate with the API
- A **temporary API token (Sanctum)** returned from the backend
- Local storage ONLY for non-sensitive session values (never keys)

The real password/master key is **never saved**.

### 📦 3. Vault Sync

When you unlock the extension:

1. The extension fetches encrypted vault items from the Sankrypt API
2. It decrypts them locally using the master key
3. Displays them in categories (banking, social, work, etc.)
4. Autofill is available if a matching URL is detected

Encrypted data is stored temporarily in memory only.

### 🎯 4. Autofill Logic

When you are on a website login form:

- The extension detects input fields
- Offers autofill suggestions
- Inserts decrypted username + password temporarily
- Clears memory immediately after use

---

## 🚀 Installation (Firefox)

1. Open **Firefox Add-ons > Debug Add-ons > Load Temporary Add-on**
2. Select the `manifest.json` file in this repository
3. The extension loads and appears in your toolbar
4. Login with your Sankrypt account
5. Enter master key → Vault unlocked

(You can publish to the Firefox Add-on Store later.)

---

## 📁 Directory Structure

```
Sankrypt-Extension/
  ├── firefox-extension/              # Extension for Fire Fox
    ├── firefox-extension/assets/              # Extension icons
    ├── popup/              # UI for popup window
    ├── content/    # Autofill + form detection
    ├── background/         # Token handling, API sync
    ├── libs/             # Encryption/decryption logic
    ├── options/                # API communication
    ├── manifest.json       # Browser extension manifest
    ├── package.json       # Browser extension package
    └── screenshots/        # Images for README
```

---

## 🧭 Workflow Summary

1. Login with email + derived auth hash
2. Receive API token from Sankrypt backend
3. Enter master key locally
4. Extension fetches encrypted vault items
5. Client decrypts data in memory
6. User views vault items or autofills login forms
7. Sensitive data wiped from memory after usage

---

## 🧰 Development

### Install dependencies

```bash
npm install
```

### Build extension files

```bash
npm run build
```

### For Firefox (temporary load)

```bash
Load manifest.json in about:debugging
```

---

## 🤝 Support

For issues, feature requests, and security reports, please open an issue in the repository.

---

**Sankrypt Extension — Secure. Private. Zero-Knowledge. Every Time.**
