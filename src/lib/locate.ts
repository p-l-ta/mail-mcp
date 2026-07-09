import { locateEnvelopeIndex, querySqlite } from "./envelope-index.js";

/**
 * Where a specific message lives in Mail.app, expressed in terms the
 * AppleScript dictionary can target directly:
 *   - accountUuid → matches `account id` (the UUID Mail.app uses internally,
 *                   extracted from the mailbox URL hostname, e.g.
 *                   "4199947E-2EBA-43D6-B36A-D44EBE8D2E73")
 *   - mailboxPath → matches `mailbox <path> of <account>` (slash-pathed
 *                   nested mailboxes work, e.g. "Folders/Amtrak").
 *   - rowId       → `messages.ROWID` in the Envelope Index, which equals the
 *                   AppleScript `id` of the message, enabling O(1) direct
 *                   access via `«class mssg» id rowId of mailbox … of account …`
 */
export interface MessageLocation {
  accountUuid: string;
  mailboxPath: string;
  rowId: number;
  /** Raw URL from the Envelope Index, useful for debugging. */
  mailboxUrl: string;
}

/**
 * Parse a mailbox URL from the Envelope Index into Mail.app navigation params.
 * Supports imap://, imaps://, ews://, pops://, etc. Returns null for local
 * "On My Mac" mailboxes (`local-mailboxes:`, `local:`, `file:`).
 *
 * Mail.app uses UUID-based URLs on modern macOS (e.g.
 * `imap://4199947E-2EBA-43D6-B36A-D44EBE8D2E73/INBOX`). The UUID hostname
 * matches `account id "UUID"` in AppleScript directly.
 */
export function parseMailboxUrl(url: string): {
  accountUuid: string;
  mailboxPath: string;
} | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const proto = parsed.protocol;
  if (proto === "local-mailboxes:" || proto === "local:" || proto === "file:") {
    return null;
  }

  const accountUuid = parsed.hostname;
  const mailboxPath = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (!accountUuid || !mailboxPath) return null;

  return { accountUuid, mailboxPath };
}

interface CacheEntry {
  value: MessageLocation | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const TTL_MS = 30_000;

/** Normalize to the bracketed form the Envelope Index stores (`<...@...>`). */
function normalizeMessageId(rfcMessageId: string): string {
  const trimmed = rfcMessageId.trim();
  return /^<.*>$/.test(trimmed) ? trimmed : `<${trimmed.replace(/^<|>$/g, "")}>`;
}

/**
 * Look up where a message lives via the Envelope Index, so the caller can
 * navigate directly to it instead of scanning every mailbox of every account.
 *
 * Returns null when the message isn't in the index (e.g. just-arrived mail
 * that hasn't been indexed yet, or a local mailbox we can't navigate by user)
 * — callers should fall back to a brute-force scan in that case.
 */
export async function locateMessage(
  rfcMessageId: string,
): Promise<MessageLocation | null> {
  const bracketed = normalizeMessageId(rfcMessageId);

  const cached = cache.get(bracketed);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const dbPath = await locateEnvelopeIndex();
  // sqlite3 CLI doesn't expose bound params; escape single quotes.
  const escaped = bracketed.replace(/'/g, "''");
  const sql = `
    SELECT m.ROWID AS row_id, mb.url AS url
    FROM messages m
    JOIN message_global_data mgd ON mgd.ROWID = m.global_message_id
    JOIN mailboxes mb ON mb.ROWID = m.mailbox
    WHERE mgd.message_id_header = '${escaped}' AND m.deleted = 0
    LIMIT 1;
  `;
  const rows = await querySqlite<{ row_id: number; url: string }>(dbPath, sql);

  let value: MessageLocation | null = null;
  if (rows[0]) {
    const parsed = parseMailboxUrl(rows[0].url);
    if (parsed) {
      value = { ...parsed, rowId: rows[0].row_id, mailboxUrl: rows[0].url };
    }
  }

  cache.set(bracketed, { value, expiresAt: Date.now() + TTL_MS });
  return value;
}

/**
 * Batch version of locateMessage — resolves many RFC message-ids in a
 * single Envelope Index query instead of one round-trip per id. Returned
 * map is keyed by the *original* (un-normalized) id strings passed in, so
 * callers can look up results positionally without re-normalizing.
 */
export async function locateMessages(
  rfcMessageIds: string[],
): Promise<Map<string, MessageLocation | null>> {
  const result = new Map<string, MessageLocation | null>();
  if (rfcMessageIds.length === 0) return result;

  const bracketedById = new Map<string, string>(); // original -> bracketed
  const uncached: string[] = []; // bracketed ids needing a DB lookup

  for (const original of rfcMessageIds) {
    const bracketed = normalizeMessageId(original);
    bracketedById.set(original, bracketed);
    const cached = cache.get(bracketed);
    if (cached && cached.expiresAt > Date.now()) {
      result.set(original, cached.value);
    } else if (!uncached.includes(bracketed)) {
      uncached.push(bracketed);
    }
  }

  if (uncached.length > 0) {
    const dbPath = await locateEnvelopeIndex();
    const inList = uncached
      .map((id) => `'${id.replace(/'/g, "''")}'`)
      .join(", ");
    const sql = `
      SELECT m.ROWID AS row_id, mgd.message_id_header AS message_id, mb.url AS url
      FROM messages m
      JOIN message_global_data mgd ON mgd.ROWID = m.global_message_id
      JOIN mailboxes mb ON mb.ROWID = m.mailbox
      WHERE mgd.message_id_header IN (${inList}) AND m.deleted = 0;
    `;
    const rows = await querySqlite<{ row_id: number; message_id: string; url: string }>(dbPath, sql);

    const rowByMessageId = new Map<string, { url: string; rowId: number }>();
    for (const row of rows) {
      if (!rowByMessageId.has(row.message_id)) {
        rowByMessageId.set(row.message_id, { url: row.url, rowId: row.row_id });
      }
    }

    for (const bracketed of uncached) {
      const entry = rowByMessageId.get(bracketed);
      let value: MessageLocation | null = null;
      if (entry) {
        const parsed = parseMailboxUrl(entry.url);
        if (parsed) value = { ...parsed, rowId: entry.rowId, mailboxUrl: entry.url };
      }
      cache.set(bracketed, { value, expiresAt: Date.now() + TTL_MS });
    }

    for (const [original, bracketed] of bracketedById) {
      if (!result.has(original)) {
        result.set(original, cache.get(bracketed)?.value ?? null);
      }
    }
  }

  return result;
}

/** Test-only — clear the lookup cache between tests. */
export function __clearLocationCache(): void {
  cache.clear();
}
