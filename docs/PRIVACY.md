# Privacy Policy — Kindly

_Updated for sign-in, backup, and expanded masking — 2026-11-29_

Kindly is a browser extension that helps you rewrite and draft text in
webpage text fields using Google's Gemini API.

## Sign-in

Kindly uses email sign-in. When you sign in, Kindly sends a one-time
code to your email address through Supabase, and you enter that code to
verify it. There is no Google or other social login.

Supabase stores only your email address, a user ID, your account
creation time, and a revoked flag that the developer sets. Nothing else
about you is stored on Supabase.

## What we collect

- When you click Generate (Rewrite or Write), the extension sends the
  following directly from your browser to Google's Gemini API
  (`generativelanguage.googleapis.com`), using your own API key: the
  draft text, your instruction, your selected tone and options, and —
  only when page context is on for that site — text from the page
  around the text box.
- Your **Gemini API key** is stored only on your device, in browser
  storage. It is encrypted with your passphrase if you set one. It is
  never sent to Supabase or to the developer.
- All other settings (tones, brand voice, saved replies, per-site
  toggles, theme, usage counts) are stored locally in
  `chrome.storage.local`.
- You can export a settings backup file from Options. The file is
  encrypted with a passphrase you choose and is saved only on your
  computer. Kindly does not upload backup files.

## Page context and never-run sites

Page context is off by default. You can turn it on for all sites in
Options, and turn it off for individual sites from the toolbar popup.

Kindly never reads or types on sites in your never-run list. Built-in
banking and health sites are always included.

## What we do NOT do

- We do not collect analytics, telemetry, or usage data.
- We do not sell or share data with anyone.
- We do not inject ads or track you.
- Kindly does not read pages until you click Generate. The extension
  creates no UI, installs no listeners and sends no messages on page
  load; it activates only after you interact with a supported text
  field, and page text is
  extracted only when you invoke a rewrite/write. Sites on your
  hidden-sites or never-run lists are hard-blocked: no icon, no context
  reads, and generation requests from those sites are refused.

## Sensitive-data filtering

Before text is sent to Gemini, Kindly automatically replaces card-like
numbers that pass a checksum, US Social Security numbers, IBANs, email
addresses, phone numbers, API keys and tokens, and credential patterns
with placeholders.

This is automatic filtering and may miss some sensitive details or replace some harmless numbers. Avoid pasting sensitive information into Kindly.

## Third parties

Text you submit is processed by **Google Gemini** under Google's API
terms and privacy policy
(https://ai.google.dev/gemini-api/terms and
https://policies.google.com/privacy). Sign-in codes are delivered by
**Supabase** under its own terms. Please do not submit sensitive
personal data you are not permitted to share with an API provider.

## Data retention

Supabase stores your email, user ID, account creation time, and access
flag only for as long as your account exists. Google retains API data
according to its own policies. Backup files exist only on your
computer. Uninstalling the extension removes all local settings; to
delete your Supabase account data, contact us below.

## Contact

hsakibraven@gmail.com
