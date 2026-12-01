# Kindly v0.2.0

## What's new

- **Pinned extension ID** — the extension keeps its storage across
  reloads and updates.
- **Email sign-in** — sign in with a one-time code sent to your email
  address. Required before using Rewrite or Write.
- **Access check** — your access status is verified with Supabase; if
  access is revoked, Kindly tells you.
- **Encrypted settings backup** — export and restore your settings and
  Gemini key from Options → Advanced → Backup, protected by a
  passphrase you choose. Backup files never leave your computer.
- **Expanded privacy masking** — emails, phone numbers, API keys and
  tokens, and credential patterns are now replaced before text is sent,
alongside card numbers, SSNs, and IBANs.
- **Privacy policy and store listing updated** to match.

## Upgrading from 0.1.2

The extension ID changes in this version, so your saved Gemini key will
not carry over. Re-enter your key once after installing. Sign in with
your email to continue.

## Install

1. Download `kindly-v0.2.0.zip` and extract it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the extracted folder.

## Updating later

Replace the files in the same folder and click **reload** on
`chrome://extensions`. Do not remove the extension — removing it deletes
its local storage.

## Requirements

- A free Gemini API key from https://aistudio.google.com
- Sign-in is by email code and requires an email approved by the
  developer. If your account is revoked, access is removed on the next
  access check.
- If you see "Your Kindly access isn't set up yet," contact the
  developer at hsakibraven@gmail.com.
