// Encrypted settings backup (kindly-backup v1).
// Contains settings + the Gemini key encrypted with the BACKUP passphrase.
// Never contains Supabase tokens, session email, drafts, or the revoked flag.

import { encryptSecret, decryptSecret, type EncryptedKeyBlob } from './crypto';
import type { SavedReply, Settings } from './messages';

export interface BackupFile {
  format: 'kindly-backup';
  version: 1;
  createdAt: string;
  settings: Omit<Settings, 'savedReplies'> & { savedReplies?: SavedReply[] };
  apiKey: EncryptedKeyBlob;
}

export async function buildBackup(opts: {
  settings: Settings;
  apiKeyPlain: string;
  passphrase: string;
  includeReplies: boolean;
}): Promise<string> {
  const settings = opts.includeReplies
    ? opts.settings
    : { ...opts.settings, savedReplies: undefined };
  const apiKey = await encryptSecret(opts.apiKeyPlain, opts.passphrase);
  const file: BackupFile = {
    format: 'kindly-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    settings,
    apiKey,
  };
  return JSON.stringify(file, null, 2);
}

export function parseBackup(text: string): BackupFile {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const f = j as Partial<BackupFile>;
  if (f.format !== 'kindly-backup' || f.version !== 1) {
    throw new Error('Not a Kindly backup file.');
  }
  if (!f.settings || typeof f.settings !== 'object' || !f.apiKey) {
    throw new Error('Backup file is incomplete.');
  }
  return f as BackupFile;
}

export async function backupKeyPlain(blob: EncryptedKeyBlob, passphrase: string): Promise<string> {
  return decryptSecret(blob, passphrase);
}
