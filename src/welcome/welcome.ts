import { getSettings, setSettings, getStoredKey, setKey } from '../shared/storage';
import { applyColorTheme, resolveTheme } from '../shared/theme';
import { sendRequest } from '../shared/client';
import type { ExtensionResponse, Settings } from '../shared/messages';
import { getSession, requestCode, verifyCode, signOut, ensureAccess } from '../background/auth';
import { initialWelcomeStep } from './route';

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
}

const taglineEl = document.getElementById('tagline') as HTMLElement;
const keyInput = $('api-key') as HTMLInputElement;
const verifyBtn = $('verify') as HTMLButtonElement;
const keyStatus = $('key-status') as HTMLElement;
const toggleBtn = $('toggle-key') as HTMLButtonElement;
const finishBtn = $('finish') as HTMLButtonElement;
const openSettingsBtn = $('open-settings') as HTMLButtonElement;
const finishTip = $('finish-tip') as HTMLElement;

const signinEmail = $('signin-email') as HTMLInputElement;
const signinCode = $('signin-code') as HTMLInputElement;
const signinSend = $('signin-send') as HTMLButtonElement;
const signinVerify = $('signin-verify') as HTMLButtonElement;
const signinOut = $('signin-out') as HTMLButtonElement;
const signinStatus = $('signin-status') as HTMLElement;
const signinCodeRow = $('signin-code-row') as HTMLElement;
const signinOutEl = $('signin-signed-out') as HTMLElement;
const signinInEl = $('signin-signed-in') as HTMLElement;
const signinEmailShow = $('signin-email-show') as HTMLElement;
const toKeyBtn = $('to-key') as HTMLButtonElement;
const keyLockedNote = $('key-locked-note') as HTMLElement;
const steps = document.querySelectorAll<HTMLElement>('.step-dot');

function showStep(n: 1 | 2 | 3) {
  for (const s of [1, 2, 3] as const) {
    $(`step-${s}`).classList.toggle('hidden', s !== n);
  }
  steps.forEach((d) => d.classList.toggle('on', Number(d.dataset.step) <= n));
}

function setStatus(el: HTMLElement, msg: string, cls: 'ok' | 'err' | '') {
  el.textContent = msg;
  el.className = `status${cls ? ` ${cls}` : ''}`;
}

function setKeyLocked(locked: boolean) {
  keyInput.disabled = locked;
  verifyBtn.disabled = locked;
  keyLockedNote.classList.toggle('hidden', !locked);
}

function renderSignin(session: { email: string } | null) {
  signinOutEl.classList.toggle('hidden', !!session);
  signinInEl.classList.toggle('hidden', !session);
  toKeyBtn.classList.toggle('hidden', !session);
  if (session) signinEmailShow.textContent = session.email;
  setKeyLocked(!session);
}

async function refreshSigninState() {
  const session = await getSession();
  renderSignin(session);
  const access = session ? await ensureAccess() : null;
  if (access?.revoked) {
    setStatus(signinStatus, 'Your access to Kindly has been turned off.', 'err');
  }
  return session;
}

signinSend.addEventListener('click', async () => {
  const email = signinEmail.value.trim();
  if (!email) {
    setStatus(signinStatus, 'Enter your email first.', 'err');
    return;
  }
  signinSend.disabled = true;
  setStatus(signinStatus, 'Sending code…', '');
  const res = await requestCode(email);
  signinSend.disabled = false;
  if (res.ok) {
    signinCodeRow.classList.remove('hidden');
    setStatus(signinStatus, 'Code sent — check your email.', 'ok');
    signinCode.focus();
  } else {
    setStatus(signinStatus, res.error ?? 'Could not send code.', 'err');
  }
});

signinVerify.addEventListener('click', async () => {
  const token = signinCode.value.trim();
  if (!token) {
    setStatus(signinStatus, 'Enter the code from your email.', 'err');
    return;
  }
  signinVerify.disabled = true;
  setStatus(signinStatus, 'Verifying…', '');
  const res = await verifyCode(signinEmail.value.trim(), token);
  signinVerify.disabled = false;
  if (res.ok) {
    setStatus(signinStatus, 'Signed in.', 'ok');
    await refreshSigninState();
    showStep(2);
    keyInput.focus();
  } else {
    setStatus(signinStatus, res.error ?? 'Verification failed.', 'err');
  }
});

signinOut.addEventListener('click', async () => {
  await signOut();
  signinCode.value = '';
  signinCodeRow.classList.add('hidden');
  setStatus(signinStatus, 'Signed out.', '');
  await refreshSigninState();
});

toKeyBtn.addEventListener('click', () => showStep(2));

toggleBtn.addEventListener('click', () => {
  keyInput.type = keyInput.type === 'password' ? 'text' : 'password';
  toggleBtn.textContent = keyInput.type === 'password' ? 'Show' : 'Hide';
});

verifyBtn.addEventListener('click', async () => {
  const key = keyInput.value.trim();
  if (!key) {
    setStatus(keyStatus, 'Enter your API key.', 'err');
    return;
  }
  verifyBtn.disabled = true;
  setStatus(keyStatus, 'Verifying…', '');
  const res = await sendRequest<ExtensionResponse>({ type: 'VERIFY_KEY', key });
  verifyBtn.disabled = false;
  if (res.type === 'VERIFY_KEY_RESULT' && res.ok) {
    await setKey(key);
    setStatus(keyStatus, `Connected — ${res.modelCount ?? ''} models available.`, 'ok');
    showStep(3);
    finishTip.classList.remove('hidden');
  } else {
    const msg =
      res.type === 'VERIFY_KEY_RESULT' && !res.ok
        ? (res.error?.message ?? 'Invalid key.')
        : 'Verification failed.';
    setStatus(keyStatus, msg, 'err');
  }
});

finishBtn.addEventListener('click', async () => {
  const current = await getSettings();
  await setSettings({ ...current, onboarded: true } as Partial<Settings>);
  window.close();
});

openSettingsBtn.addEventListener('click', () => {
  void chrome.runtime.openOptionsPage();
  window.close();
});

async function init() {
  const settings = await getSettings();
  applyColorTheme(
    document.documentElement,
    settings.colorTheme,
    resolveTheme(settings.theme ?? 'auto'),
  );
  const session = await refreshSigninState();
  const hasKey = !!(await getStoredKey());
  const step = initialWelcomeStep(!!session, hasKey);
  if (step === 1) {
    taglineEl.textContent = 'Sign in to get started';
    showStep(1);
  } else if (step === 2) {
    taglineEl.textContent = 'Almost there — connect Gemini';
    showStep(2);
  } else {
    taglineEl.textContent = "You're already set up";
    showStep(3);
    finishTip.classList.remove('hidden');
  }
}

void init();
