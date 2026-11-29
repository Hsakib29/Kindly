import { PRODUCT_NAME, TAGLINE } from '../shared/brand';
import { patternBackgroundImage, PATTERN_BACKGROUND_SIZE } from '../shared/pattern';
import { appPalette, patternActive, applyColorTheme, paletteChips } from '../shared/theme';
import { sendRequest } from '../shared/client';
import {
  clearKey,
  getSettings,
  getStoredKey,
  isEncryptedKey,
  setKey,
  setSettings,
  setStoredKey,
} from '../shared/storage';
import { encryptSecret, decryptSecret } from '../shared/crypto';
import { buildBackup, parseBackup, backupKeyPlain } from '../shared/backup';
import type { ExtensionResponse, Settings } from '../shared/messages';
import { requestCode, verifyCode, signOut, getSession, ensureAccess } from '../background/auth';

type VerifyResult = Extract<ExtensionResponse, { type: 'VERIFY_KEY_RESULT' }>;

const title = document.getElementById('app-title');
if (title) title.textContent = PRODUCT_NAME;
document.title = `${PRODUCT_NAME} Options`;
const tagline = document.getElementById('tagline');
if (tagline) tagline.textContent = TAGLINE;

const buttons = document.querySelectorAll<HTMLButtonElement>('nav button');
const sections = document.querySelectorAll<HTMLElement>('main section, body > section');

for (const button of buttons) {
  button.addEventListener('click', () => {
    const target = button.dataset.section;
    for (const b of buttons) {
      b.setAttribute('aria-current', String(b === button));
    }
    for (const section of sections) {
      section.hidden = section.id !== target;
    }
  });
}

// ---------- API key section (P1.4) ----------

const keyInput = document.getElementById('api-key-input') as HTMLInputElement;
const toggleKey = document.getElementById('toggle-key') as HTMLButtonElement;
const verifyKey = document.getElementById('verify-key') as HTMLButtonElement;
const clearKeyButton = document.getElementById('clear-key') as HTMLButtonElement;
const keyStatus = document.getElementById('key-status') as HTMLParagraphElement;

function setStatus(message: string, kind?: 'ok' | 'err') {
  keyStatus.textContent = message;
  keyStatus.className = `status${kind ? ` ${kind}` : ''}`;
}

toggleKey.addEventListener('click', () => {
  const show = keyInput.type === 'password';
  keyInput.type = show ? 'text' : 'password';
  toggleKey.textContent = show ? 'Hide' : 'Show';
});

async function initKeyField() {
  try {
    const saved = await getStoredKey();
    if (!saved) return;
    if (isEncryptedKey(saved)) {
      keyInput.placeholder = 'Saved key: encrypted';
    } else {
      keyInput.placeholder = `Saved key: ${saved.slice(0, 6)}…${saved.slice(-4)}`;
    }
    setStatus('A key is saved. Paste a new one to replace it.', 'ok');
  } catch (err) {
    console.warn('[Kindly] could not read saved key state:', err);
    keyInput.placeholder = '';
  }
}

verifyKey.addEventListener('click', async () => {
  const key = keyInput.value.trim();
  if (!key) {
    setStatus('Paste an API key first.', 'err');
    return;
  }
  verifyKey.disabled = true;
  setStatus('Verifying…');
  try {
    // K-02: never overwrite an encrypted key blob with plain text.
    const stored = await getStoredKey();
    const wasEncrypted = isEncryptedKey(stored);
    const passphrase = wasEncrypted ? keyPass.value : '';
    if (wasEncrypted && passphrase.length < 12) {
      setStatus('Enter your passphrase to keep the new key protected.', 'err');
      return;
    }
    const res = await sendRequest<VerifyResult>({ type: 'VERIFY_KEY', key });
    if (res.type === 'VERIFY_KEY_RESULT' && res.ok) {
      if (wasEncrypted) {
        await setStoredKey(await encryptSecret(key, passphrase));
        // Drop the cached session key so the old unlocked key isn't reused.
        await sendRequest<ExtensionResponse>({ type: 'LOCK_KEY' });
        keyInput.value = '';
        keyPass.value = '';
        setStatus('Key verified and saved, still protected.', 'ok');
      } else {
        await setKey(key);
        keyInput.value = '';
        setStatus(`Key works — ${res.modelCount ?? '?'} models available.`, 'ok');
      }
      initKeyField();
    } else if (res.type === 'VERIFY_KEY_RESULT') {
      setStatus(res.error?.message ?? 'Key verification failed.', 'err');
    } else {
      setStatus('Unexpected response from service worker.', 'err');
    }
  } catch (err) {
    setStatus(err instanceof Error ? err.message : String(err), 'err');
  } finally {
    verifyKey.disabled = false;
  }
});

clearKeyButton.addEventListener('click', async () => {
  if (!window.confirm('Clear the saved Gemini API key? This cannot be undone.')) return;
  await clearKey();
  keyInput.value = '';
  setStatus('Saved key cleared.', 'ok');
  initKeyField();
});

void initKeyField();

// ---------- Models section (P5.4) ----------
// Custom listbox dropdown — the native <select> popup ignores page
// colors on Windows, leaving light text on a white list in dark mode.

const dropdown = document.getElementById('router-dropdown') as HTMLElement;
const dropdownButton = dropdown.querySelector('.dropdown-button') as HTMLButtonElement;
const dropdownLabel = dropdown.querySelector('.dropdown-label') as HTMLElement;
const dropdownList = dropdown.querySelector('.dropdown-list') as HTMLUListElement;
const routerStatus = document.getElementById('router-status') as HTMLParagraphElement;

const LABELS: Record<string, string> = {
  auto: 'Auto (recommended)',
  speed: 'Prefer speed',
  quality: 'Prefer quality',
};

let open = false;
let activeIndex = -1;

function options(): HTMLElement[] {
  return Array.from(dropdownList.querySelectorAll<HTMLElement>('[role="option"]'));
}

function setOpen(next: boolean) {
  open = next;
  dropdownList.hidden = !open;
  dropdownButton.setAttribute('aria-expanded', String(open));
  if (open) {
    const selected = options().findIndex((o) => o.getAttribute('aria-selected') === 'true');
    activeIndex = selected >= 0 ? selected : 0;
    highlight(activeIndex);
  }
}

function highlight(index: number) {
  const opts = options();
  activeIndex = (index + opts.length) % opts.length;
  opts.forEach((o, i) => o.classList.toggle('active', i === activeIndex));
}

function select(index: number) {
  const opt = options()[index];
  if (!opt) return;
  for (const o of options()) {
    o.setAttribute('aria-selected', String(o === opt));
  }
  dropdownLabel.textContent = opt.querySelector('.opt')?.textContent ?? opt.textContent ?? '';
  setOpen(false);
  void savePreference(opt.dataset.value ?? 'auto');
}

async function savePreference(value: string) {
  const res = await sendRequest<ExtensionResponse>({
    type: 'SET_SETTINGS',
    patch: { routerPreference: value as 'auto' | 'speed' | 'quality' },
  });
  if (res.type === 'SETTINGS') {
    flashSaved(routerStatus);
  }
}

dropdownButton.addEventListener('click', () => setOpen(!open));

dropdownList.addEventListener('click', (e) => {
  const opt = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
  if (opt) select(options().indexOf(opt));
});

dropdownButton.addEventListener('keydown', (e) => {
  if (
    !open &&
    (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ')
  ) {
    e.preventDefault();
    setOpen(true);
    return;
  }
  if (!open) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    highlight(activeIndex + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    highlight(activeIndex - 1);
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    select(activeIndex);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    setOpen(false);
  } else if (e.key.length === 1) {
    // Type-ahead: jump to the first option starting with the typed letter.
    const letter = e.key.toLowerCase();
    const idx = options().findIndex((o) =>
      (o.textContent ?? '').trim().toLowerCase().startsWith(letter),
    );
    if (idx >= 0) highlight(idx);
  }
});

document.addEventListener('click', (e) => {
  if (open && !dropdown.contains(e.target as Node)) setOpen(false);
});

async function initRouter() {
  const settings = await getSettings();
  const value = settings.routerPreference;
  for (const o of options()) {
    o.setAttribute('aria-selected', String(o.dataset.value === value));
  }
  dropdownLabel.textContent = LABELS[value] ?? LABELS.auto;
}

void initRouter();

// ---------- Developer section (debug logging) ----------

const debugCheckbox = document.getElementById('debug-logging') as HTMLInputElement;

async function initDebug() {
  const settings = await getSettings();
  debugCheckbox.checked = settings.debug;
}

debugCheckbox.addEventListener('change', async () => {
  const res = await sendRequest<ExtensionResponse>({
    type: 'SET_SETTINGS',
    patch: { debug: debugCheckbox.checked },
  });
  if (res.type === 'SETTINGS') {
    debugCheckbox.checked = res.settings.debug;
  }
});

void initDebug();

// ---------- Custom tones (P7.2) ----------

const toneList = document.getElementById('tone-list') as HTMLElement;
const toneName = document.getElementById('tone-name') as HTMLInputElement;
const toneInstruction = document.getElementById('tone-instruction') as HTMLInputElement;
const tonePinned = document.getElementById('tone-pinned') as HTMLInputElement;
const toneAdd = document.getElementById('tone-add') as HTMLButtonElement;
const toneStatus = document.getElementById('tone-status') as HTMLParagraphElement;

let customTones: import('../shared/messages').CustomTone[] = [];

function renderTones() {
  toneList.innerHTML = '';
  const empty = document.getElementById('tone-empty') as HTMLElement;
  empty.hidden = customTones.length > 0;
  for (const t of customTones) {
    const row = document.createElement('div');
    row.className = 'tone-item';
    row.innerHTML = `<span class="name"></span><span class="instr"></span>`;
    (row.querySelector('.name') as HTMLElement).textContent =
      t.name + (t.pinned ? ' (pinned)' : '');
    (row.querySelector('.instr') as HTMLElement).textContent = t.instruction;
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.textContent = t.pinned ? 'Unpin' : 'Pin';
    pin.addEventListener('click', () => {
      customTones = customTones.map((x) => (x.id === t.id ? { ...x, pinned: !x.pinned } : x));
      void saveTones();
    });
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Delete';
    del.addEventListener('click', () => {
      customTones = customTones.filter((x) => x.id !== t.id);
      void saveTones();
    });
    row.append(pin, del);
    toneList.appendChild(row);
  }
}

async function saveTones() {
  const res = await sendRequest<ExtensionResponse>({
    type: 'SET_SETTINGS',
    patch: { customTones },
  });
  if (res.type === 'SETTINGS') {
    customTones = res.settings.customTones;
    renderTones();
    flashSaved(toneStatus);
  }
}

toneAdd.addEventListener('click', () => {
  const name = toneName.value.trim();
  const instruction = toneInstruction.value.trim();
  if (!name || !instruction) {
    toneStatus.textContent = 'Name and instruction are required.';
    toneStatus.className = 'status err';
    return;
  }
  customTones = [
    ...customTones,
    { id: crypto.randomUUID(), name, instruction, pinned: tonePinned.checked },
  ];
  toneName.value = '';
  toneInstruction.value = '';
  tonePinned.checked = false;
  void saveTones();
});

// ---------- Brand voice (P7.1) ----------

const bvCompany = document.getElementById('bv-company') as HTMLInputElement;
const bvGreeting = document.getElementById('bv-greeting') as HTMLInputElement;
const bvClosing = document.getElementById('bv-closing') as HTMLInputElement;
const bvUse = document.getElementById('bv-use') as HTMLInputElement;
const bvAvoid = document.getElementById('bv-avoid') as HTMLInputElement;
const bvStatus = document.getElementById('bv-status') as HTMLParagraphElement;

const splitCsv = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

async function saveBrandVoice() {
  const formality = (
    document.querySelector('input[name="bv-formality"]:checked') as HTMLInputElement
  )?.value as 'casual' | 'neutral' | 'formal' | '' | undefined;
  const res = await sendRequest<ExtensionResponse>({
    type: 'SET_SETTINGS',
    patch: {
      brandVoice: {
        companyName: bvCompany.value.trim() || undefined,
        greeting: bvGreeting.value.trim() || undefined,
        closing: bvClosing.value.trim() || undefined,
        wordsToUse: splitCsv(bvUse.value),
        wordsToAvoid: splitCsv(bvAvoid.value),
        formality: formality || undefined,
      },
    },
  });
  if (res.type === 'SETTINGS') {
    flashSaved(bvStatus);
  }
}

for (const el of [bvCompany, bvGreeting, bvClosing, bvUse, bvAvoid]) {
  el.addEventListener('change', () => void saveBrandVoice());
}
for (const radio of Array.from(document.querySelectorAll('input[name="bv-formality"]'))) {
  radio.addEventListener('change', () => void saveBrandVoice());
}

async function initTonesAndVoice() {
  const settings = await getSettings();
  customTones = settings.customTones ?? [];
  renderTones();
  const bv = settings.brandVoice ?? {};
  bvCompany.value = bv.companyName ?? '';
  bvGreeting.value = bv.greeting ?? '';
  bvClosing.value = bv.closing ?? '';
  bvUse.value = (bv.wordsToUse ?? []).join(', ');
  bvAvoid.value = (bv.wordsToAvoid ?? []).join(', ');
  const f = bv.formality ?? '';
  const radio = document.querySelector(
    `input[name="bv-formality"][value="${f}"]`,
  ) as HTMLInputElement | null;
  if (radio) radio.checked = true;
}

void initTonesAndVoice();

// ---------- Never-run sites (P7.3) ----------

const pageCtxGlobal = document.getElementById('page-context-global') as HTMLInputElement;
const pageCtxStatus = document.getElementById('page-context-status') as HTMLElement;
const neverRunArea = document.getElementById('never-run') as HTMLTextAreaElement;
const sitesStatus = document.getElementById('sites-status') as HTMLParagraphElement;

async function initPageContextGlobal() {
  pageCtxGlobal.checked = (await getSettings()).pageContextEnabled ?? false;
}
pageCtxGlobal.addEventListener('change', async () => {
  await setSettings({ pageContextEnabled: pageCtxGlobal.checked });
  flashSaved(pageCtxStatus);
});
void initPageContextGlobal();

async function initNeverRun() {
  const settings = await getSettings();
  // First run: seed the editable list with the defaults so the user can
  // remove entries — an explicitly emptied list then means "allow all".
  if (settings.neverRunSites.length === 0) {
    const { DEFAULT_NEVER_RUN_SITES } = await import('../shared/messages');
    await sendRequest<ExtensionResponse>({
      type: 'SET_SETTINGS',
      patch: { neverRunSites: [...DEFAULT_NEVER_RUN_SITES] },
    });
    neverRunArea.value = DEFAULT_NEVER_RUN_SITES.join(String.fromCharCode(10));
    return;
  }
  neverRunArea.value = settings.neverRunSites.join('\n');
}

document.getElementById('never-run-reset')?.addEventListener('click', async () => {
  const { DEFAULT_NEVER_RUN_SITES } = await import('../shared/messages');
  await sendRequest<ExtensionResponse>({
    type: 'SET_SETTINGS',
    patch: { neverRunSites: [...DEFAULT_NEVER_RUN_SITES] },
  });
  neverRunArea.value = DEFAULT_NEVER_RUN_SITES.join(String.fromCharCode(10));
  sitesStatus.textContent = 'Reset to defaults.';
  sitesStatus.className = 'status ok';
});

let neverRunTimer: number | undefined;
neverRunArea.addEventListener('input', () => {
  window.clearTimeout(neverRunTimer);
  neverRunTimer = window.setTimeout(async () => {
    const lines = neverRunArea.value
      .split('\n')
      .map((l) => l.trim().toLowerCase())
      .filter(Boolean);
    const res = await sendRequest<ExtensionResponse>({
      type: 'SET_SETTINGS',
      patch: { neverRunSites: lines },
    });
    if (res.type === 'SETTINGS') {
      flashSaved(sitesStatus);
    }
  }, 600);
});

void initNeverRun();

// ---------- Saved replies (P7.4) ----------

const replyList = document.getElementById('reply-list') as HTMLElement;
const replyTitle = document.getElementById('reply-title') as HTMLInputElement;
const replyText = document.getElementById('reply-text') as HTMLInputElement;
const replyAdd = document.getElementById('reply-add') as HTMLButtonElement;
const replyStatus = document.getElementById('reply-status') as HTMLParagraphElement;

let savedReplies: import('../shared/messages').SavedReply[] = [];

function renderReplies() {
  replyList.innerHTML = '';
  const empty = document.getElementById('reply-empty') as HTMLElement;
  empty.hidden = savedReplies.length > 0;
  for (const r of savedReplies) {
    const row = document.createElement('div');
    row.className = 'tone-item';
    row.innerHTML = `<span class="name"></span><span class="instr"></span>`;
    (row.querySelector('.name') as HTMLElement).textContent = r.title;
    (row.querySelector('.instr') as HTMLElement).textContent = r.text;
    const del = document.createElement('button');
    del.type = 'button';
    del.textContent = 'Delete';
    del.addEventListener('click', () => {
      savedReplies = savedReplies.filter((x) => x.id !== r.id);
      void saveReplies();
    });
    row.append(del);
    replyList.appendChild(row);
  }
}

async function saveReplies() {
  const res = await sendRequest<ExtensionResponse>({
    type: 'SET_SETTINGS',
    patch: { savedReplies },
  });
  if (res.type === 'SETTINGS') {
    savedReplies = res.settings.savedReplies;
    renderReplies();
    flashSaved(replyStatus);
  }
}

replyAdd.addEventListener('click', () => {
  const title = replyTitle.value.trim();
  const text = replyText.value.trim();
  if (!title || !text) {
    replyStatus.textContent = 'Title and wording are required.';
    replyStatus.className = 'status err';
    return;
  }
  savedReplies = [...savedReplies, { id: crypto.randomUUID(), title, text }];
  replyTitle.value = '';
  replyText.value = '';
  void saveReplies();
});

// load saved replies alongside tones/voice
const _initReplies = async () => {
  const settings = await getSettings();
  savedReplies = settings.savedReplies ?? [];
  renderReplies();
};
void _initReplies();

// ---------- Optional key encryption (P8.7) ----------

const keyProtect = document.getElementById('key-protect') as HTMLElement;
const keyPass = document.getElementById('key-pass') as HTMLInputElement;
const keyUnlock = document.getElementById('key-unlock') as HTMLButtonElement;
const keyLock = document.getElementById('key-lock') as HTMLButtonElement;
const keyEncrypt = document.getElementById('key-encrypt') as HTMLButtonElement;
const keyStatusEl = document.getElementById('key-status') as HTMLElement;

async function refreshKeyState() {
  const res = (await sendRequest<ExtensionResponse>({ type: 'GET_KEY_STATE' })) as Extract<
    ExtensionResponse,
    { type: 'KEY_STATE' }
  >;
  if (res.type !== 'KEY_STATE') return;
  keyProtect.hidden = false;
  keyStatusEl.textContent = res.protected
    ? res.unlocked
      ? 'Key is encrypted and unlocked.'
      : 'Key is encrypted — enter your passphrase to unlock.'
    : 'Key stored unencrypted.';
  keyUnlock.hidden = !res.protected || res.unlocked;
  keyLock.hidden = !(res.protected && res.unlocked);
  keyEncrypt.hidden = res.protected;
}

keyEncrypt.addEventListener('click', async () => {
  const passphrase = keyPass.value;
  if (passphrase.length < 12) {
    keyStatusEl.textContent = 'Passphrase must be at least 12 characters.';
    keyStatusEl.className = 'status err';
    return;
  }
  const res = (await sendRequest<ExtensionResponse>({
    type: 'ENCRYPT_KEY',
    passphrase,
  })) as ExtensionResponse;
  if (res.type === 'KEY_STATE') {
    keyPass.value = '';
    keyStatusEl.textContent = 'Key encrypted.';
    keyStatusEl.className = 'status ok';
    await refreshKeyState();
  } else if (res.type === 'ERROR') {
    keyStatusEl.textContent = res.error.message;
    keyStatusEl.className = 'status err';
  }
});

keyUnlock.addEventListener('click', async () => {
  const res = (await sendRequest<ExtensionResponse>({
    type: 'UNLOCK_KEY',
    passphrase: keyPass.value,
  })) as ExtensionResponse;
  if (res.type === 'KEY_STATE') {
    keyPass.value = '';
    keyStatusEl.textContent = 'Unlocked.';
    keyStatusEl.className = 'status ok';
    await refreshKeyState();
  } else if (res.type === 'ERROR') {
    keyStatusEl.textContent = res.error.message;
    keyStatusEl.className = 'status err';
  }
});

keyLock.addEventListener('click', async () => {
  await sendRequest<ExtensionResponse>({ type: 'LOCK_KEY' });
  await refreshKeyState();
});

void refreshKeyState();

// ---------- Appearance theme ----------

const themeRadios = Array.from(
  document.querySelectorAll('input[name="app-theme"]'),
) as HTMLInputElement[];
const themeStatus = document.getElementById('theme-status') as HTMLElement;

/** Show "Saved." briefly, then clear so the next edit gives fresh feedback. */
function flashSaved(el: HTMLElement) {
  el.textContent = 'Saved.';
  el.className = 'status ok';
  window.setTimeout(() => {
    if (el.textContent === 'Saved.') {
      el.textContent = '';
      el.className = 'status';
    }
  }, 2500);
}

let colorThemePref: 'classic' | 'rhododendron' = 'classic';

function applyThemeAttr(mode: 'light' | 'dark') {
  document.documentElement.dataset.theme = mode;
  applyColorTheme(document.documentElement, colorThemePref, mode);
  applyMainPattern();
  paintSwatches(mode);
}

// Botanical pattern lives ONLY on <main> (behind the solid cards),
// and only when colorTheme is 'rhododendron' with strength > 0.
function applyMainPattern() {
  const main = document.querySelector<HTMLElement>('main');
  if (!main) return;
  void getSettings().then((st) => {
    const on = patternActive(st.colorTheme, st.patternStrength);
    main.style.backgroundImage = on
      ? patternBackgroundImage(mode(), st.patternStrength ?? 0)
      : 'none';
    main.style.backgroundSize = PATTERN_BACKGROUND_SIZE;
    main.style.backgroundRepeat = 'repeat';
    const pal = appPalette(st.colorTheme, mode());
    main.style.backgroundColor = pal.bg;
  });
}
function mode(): 'light' | 'dark' {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

async function initTheme() {
  const settings = await getSettings();
  const pref = settings.theme ?? 'auto';
  const radio = themeRadios.find((r) => r.value === pref);
  if (radio) radio.checked = true;
  applyThemeAttr(
    pref === 'dark'
      ? 'dark'
      : pref === 'light'
        ? 'light'
        : matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light',
  );
  // keep auto in sync with system
  if (pref === 'auto') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      applyThemeAttr(e.matches ? 'dark' : 'light');
    });
  }
}

for (const r of themeRadios) {
  r.addEventListener('change', async () => {
    const pref = r.value as 'auto' | 'light' | 'dark';
    const res = await sendRequest<ExtensionResponse>({
      type: 'SET_SETTINGS',
      patch: { theme: pref },
    });
    if (res.type === 'SETTINGS') {
      applyThemeAttr(
        pref === 'auto'
          ? matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light'
          : pref,
      );
      flashSaved(themeStatus);
    }
  });
}
// ---------- Color theme + pattern strength ----------
const colorRadios = Array.from(
  document.querySelectorAll('input[name="color-theme"]'),
) as HTMLInputElement[];
const strengthInput = document.getElementById('pattern-strength') as HTMLInputElement | null;
const strengthValue = document.getElementById('pattern-strength-value') as HTMLElement | null;

function paintSwatches(mode: 'light' | 'dark') {
  for (const ct of ['classic', 'rhododendron'] as const) {
    const chips = paletteChips(ct, mode);
    const label = document
      .querySelector(`input[name="color-theme"][value="${ct}"]`)
      ?.closest('.swatch-chip');
    label?.querySelectorAll<HTMLElement>('.strip i[data-chip]').forEach((el, i) => {
      el.style.background = chips[i];
    });
    // Rhododendron card gets a live pattern swatch.
    const pat = label?.querySelector<HTMLElement>('.strip i.pat');
    if (pat) {
      const st = Number(strengthInput?.value ?? 22);
      pat.style.backgroundImage = patternActive('rhododendron', st)
        ? patternBackgroundImage(mode, st)
        : 'none';
      pat.style.backgroundColor = chips[1];
    }
  }
}

function syncStrengthVisibility() {
  const rhodo = colorRadios.find((r) => r.value === 'rhododendron')?.checked;
  const wrap = document.getElementById('pattern-strength-row');
  if (wrap) wrap.hidden = !rhodo;
  if (strengthValue && strengthInput) strengthValue.textContent = String(strengthInput.value);
}

async function initColorTheme() {
  const st = await getSettings();
  const r = colorRadios.find((x) => x.value === (st.colorTheme ?? 'classic'));
  if (r) r.checked = true;
  colorThemePref = (st.colorTheme ?? 'classic') as 'classic' | 'rhododendron';
  if (strengthInput) strengthInput.value = String(st.patternStrength ?? 22);
  syncStrengthVisibility();
  applyColorTheme(document.documentElement, colorThemePref, mode());
  paintSwatches(mode());
}
for (const r of colorRadios) {
  r.addEventListener('change', async () => {
    const ct = r.value as 'classic' | 'rhododendron';
    await setSettings({ colorTheme: ct });
    colorThemePref = ct;
    flashSaved(themeStatus);
    applyColorTheme(document.documentElement, ct, mode());
    syncStrengthVisibility();
    applyMainPattern();
    paintSwatches(mode());
  });
}
strengthInput?.addEventListener('input', () => {
  if (strengthValue) strengthValue.textContent = strengthInput.value;
  paintSwatches(mode());
});
strengthInput?.addEventListener('change', async () => {
  await setSettings({ patternStrength: Number(strengthInput.value) });
  flashSaved(themeStatus);
  applyMainPattern();
});
void initColorTheme();
// Live updates when settings change elsewhere.
chrome.storage.onChanged.addListener((changes) => {
  if (changes.settings) {
    void initColorTheme();
    applyMainPattern();
  }
});

void initTheme();

// ---------- Sign-in (Supabase email code) ----------

const signinEmail = document.getElementById('signin-email') as HTMLInputElement;
const signinCode = document.getElementById('signin-code') as HTMLInputElement;
const signinSend = document.getElementById('signin-send') as HTMLButtonElement;
const signinVerify = document.getElementById('signin-verify') as HTMLButtonElement;
const signinOut = document.getElementById('signin-out') as HTMLButtonElement;
const signinStatus = document.getElementById('signin-status') as HTMLElement;
const signinOutEl = document.getElementById('signin-signed-out') as HTMLElement;
const signinInEl = document.getElementById('signin-signed-in') as HTMLElement;
const signinEmailShow = document.getElementById('signin-email-show') as HTMLElement;
const signinCodeRow = document.getElementById('signin-code-row') as HTMLElement;

function renderSignin(session: { email: string } | null) {
  signinOutEl.hidden = !!session;
  signinInEl.hidden = !session;
  if (session) signinEmailShow.textContent = session.email;
}

async function initSignin() {
  const session = await getSession();
  renderSignin(session);
  if (session) {
    const access = await ensureAccess();
    if (access?.revoked) {
      signinStatus.textContent = 'Your access to Kindly has been turned off.';
      signinStatus.className = 'status err';
    }
  }
}

signinSend.addEventListener('click', async () => {
  const email = signinEmail.value.trim();
  if (!email) {
    signinStatus.textContent = 'Enter your email first.';
    signinStatus.className = 'status err';
    return;
  }
  signinSend.disabled = true;
  signinStatus.textContent = 'Sending code…';
  signinStatus.className = 'status';
  const res = await requestCode(email);
  signinSend.disabled = false;
  if (res.ok) {
    signinCodeRow.hidden = false;
    signinStatus.textContent = 'Code sent — check your email.';
    signinStatus.className = 'status ok';
    signinCode.focus();
  } else {
    signinStatus.textContent = res.error ?? 'Could not send code.';
    signinStatus.className = 'status err';
  }
});

signinVerify.addEventListener('click', async () => {
  const email = signinEmail.value.trim();
  const token = signinCode.value.trim();
  if (!token) {
    signinStatus.textContent = 'Enter the code from your email.';
    signinStatus.className = 'status err';
    return;
  }
  signinVerify.disabled = true;
  signinStatus.textContent = 'Verifying…';
  signinStatus.className = 'status';
  const res = await verifyCode(email, token);
  signinVerify.disabled = false;
  if (res.ok) {
    signinStatus.textContent = 'Signed in.';
    signinStatus.className = 'status ok';
    renderSignin(await getSession());
  } else {
    signinStatus.textContent = res.error ?? 'Verification failed.';
    signinStatus.className = 'status err';
  }
});

signinOut.addEventListener('click', async () => {
  await signOut();
  signinCode.value = '';
  signinCodeRow.hidden = true;
  signinStatus.textContent = 'Signed out.';
  signinStatus.className = 'status';
  renderSignin(null);
});

void initSignin();

// ---------- Encrypted backup ----------

const bPass1 = document.getElementById('backup-pass1') as HTMLInputElement;
const bPass2 = document.getElementById('backup-pass2') as HTMLInputElement;
const bReplies = document.getElementById('backup-replies') as HTMLInputElement;
const bExport = document.getElementById('backup-export') as HTMLButtonElement;
const bFile = document.getElementById('backup-file') as HTMLInputElement;
const bImportPass = document.getElementById('backup-import-pass') as HTMLInputElement;
const bImport = document.getElementById('backup-import') as HTMLButtonElement;
const bStatus = document.getElementById('backup-status') as HTMLElement;

function bstatus(msg: string, cls: 'ok' | 'err' | '') {
  bStatus.textContent = msg;
  bStatus.className = `status${cls ? ` ${cls}` : ''}`;
}

bExport.addEventListener('click', async () => {
  const p1 = bPass1.value;
  const p2 = bPass2.value;
  if (p1.length < 12) {
    bstatus('Passphrase must be at least 12 characters.', 'err');
    return;
  }
  if (p1 !== p2) {
    bstatus('Passphrases do not match.', 'err');
    return;
  }
  const stored = await getStoredKey();
  if (!stored) {
    bstatus('No API key saved — nothing to back up.', 'err');
    return;
  }
  let keyPlain: string;
  if (isEncryptedKey(stored)) {
    const devicePass = window.prompt('Enter this device\u2019s key passphrase to decrypt the key for backup:');
    if (!devicePass) {
      bstatus('Backup cancelled.', '');
      return;
    }
    try {
      keyPlain = await decryptSecret(stored, devicePass);
    } catch {
      bstatus('Could not decrypt the key — wrong passphrase?', 'err');
      return;
    }
  } else {
    keyPlain = stored;
  }
  const settings = await getSettings();
  const json = await buildBackup({
    settings,
    apiKeyPlain: keyPlain,
    passphrase: p1,
    includeReplies: bReplies.checked,
  });
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `kindly-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  bPass1.value = bPass2.value = '';
  bstatus('Backup saved.', 'ok');
});

bImport.addEventListener('click', async () => {
  const file = bFile.files?.[0];
  const pass = bImportPass.value;
  if (!file) {
    bstatus('Choose a backup file first.', 'err');
    return;
  }
  if (pass.length < 1) {
    bstatus('Enter the backup passphrase.', 'err');
    return;
  }
  let backup;
  try {
    backup = parseBackup(await file.text());
  } catch (e) {
    bstatus(e instanceof Error ? e.message : 'Invalid backup file.', 'err');
    return;
  }
  let keyPlain: string;
  try {
    keyPlain = await backupKeyPlain(backup.apiKey, pass);
  } catch {
    bstatus('Wrong passphrase or corrupt backup — nothing was changed.', 'err');
    return;
  }
  const encryptHere = window.confirm(
    'Encrypt the restored key on this device with a passphrase?\n\nOK = yes (you will be asked for a passphrase)\nCancel = store it unencrypted',
  );
  if (encryptHere) {
    const devicePass = window.prompt('Choose a device passphrase (12+ characters):');
    if (!devicePass || devicePass.length < 12) {
      bstatus('Restore cancelled — key passphrase too short.', 'err');
      return;
    }
    await setStoredKey(await encryptSecret(keyPlain, devicePass));
  } else {
    await setStoredKey(keyPlain);
  }
  const { savedReplies, ...restSettings } = backup.settings;
  const current = await getSettings();
  await setSettings({
    ...restSettings,
    savedReplies: Array.isArray(savedReplies) ? savedReplies : current.savedReplies,
  } as Partial<Settings>);
  const session = await getSession();
  bstatus(session ? 'Restore complete.' : 'Restore complete. Sign in to continue.', 'ok');
  bImportPass.value = '';
});
