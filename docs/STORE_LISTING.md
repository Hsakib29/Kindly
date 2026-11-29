# Chrome Web Store — Listing Draft

## Name

Kindly

## Short description (max 132 chars)

AI replies that sound right, in your text boxes — powered by Gemini.

## Category

Productivity

## Detailed description

Kindly adds a quiet AI assistant to text fields across the web — Gmail,
ChatGPT, support desks, forums, docs, in many everyday apps and websites,
including Gmail and ChatGPT.

**Rewrite** — select text (or just pause typing), pick a tone, and get
three ready-to-send variants: short, balanced, and detailed. Every
variant responds to the conversation around it — names, questions, and
tone — using page context you control.

**Write** — describe what you need in plain words and get polished
drafts for emails, replies, and messages. Attach approved saved replies
for wording that must stay exact.

**Built for real work:**

- Tones: professional, warm, short, direct, empathetic, friendly, plus
  your own custom presets and brand voice (greeting, closing, words to
  use/avoid).
- Page context: understands who you're replying to and what was said —
  you can preview exactly what it reads, and turn it off per site.
- Never-run list: banking, health, and any site you choose are never
  read or touched.
- Your own Gemini API key — free tier works. Optionally encrypted with
  a passphrase.
- Keyboard-first: Alt+R opens, Ctrl+Enter applies, Esc closes.

**Privacy-first:** sign in with your email (a one-time code sent via
Supabase — Supabase stores only your email, user ID, and an access
flag). No analytics, no advertising, no sale of data. Your Gemini key
is stored only on your device, and text goes only from your browser to
Google's Gemini API when you ask for a rewrite. Encrypted settings
backups stay on your computer — Kindly never uploads them.

Before text is sent to Gemini, Kindly automatically replaces card-like numbers that pass a checksum, US Social Security numbers, IBANs, email addresses, phone numbers, API keys and tokens, and credential patterns with placeholders. This is automatic filtering and may miss some sensitive details or replace some harmless numbers. Avoid pasting sensitive information into Kindly.

## Permission justifications (for review)

- **storage** — saves your API key (optionally encrypted), tones,
  settings, per-site toggles, usage counts, and sign-in session
  locally.
- **Host permission `generativelanguage.googleapis.com`** — Gemini API
  requests when you invoke rewrite/write, sent directly from the
  browser with your own key.
- **Host permission for the Supabase project URL** — email sign-in
  (one-time code) and the access check only. Supabase stores your
  email, user ID, account creation time, and a revoked flag — nothing
  else.
- **Content scripts on all URLs** — required to detect editable text
  fields and show the floating icon. The extension reads a page only when you click Generate: no UI,
  listeners, timers or messages exist until you interact with a text
  field; page text is read only when you request a rewrite/write, and
  hidden/never-run sites are hard-blocked.
- **No `activeTab`, no `tabs`, no `webRequest`, no remote code.**

## Single purpose statement

"Rewrite and draft text in web text fields using the user's own Gemini
API key."

## Graphics needed

- 128×128 icon (have: `public/icons/icon-128.png`)
- 440×280 small promo tile, 920×680 large promo tile, 1400×560 marquee
- 5–6 screenshots: panel on Gmail reply, Write tab, tone chips,
  options page, popup
