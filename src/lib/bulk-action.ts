import { runAppleScript } from "./applescript.js";
import { locateMessages } from "./locate.js";

// Record separator for output records; tab separates id from status within a record.
const RECORD_SEP = "\n";
const FIELD_SEP = "\t";

export interface BulkActionOptions {
  /** RFC message-ids (with or without angle brackets) to act on. */
  messageIds: string[];
  /**
   * AppleScript snippet executed once `foundMsg` is bound.
   * Must set the variable `itemResult` to a string — do NOT `return` from
   * inside it, since the surrounding loop needs to keep going.
   */
  action: string;
  /** Extra string args to pass through to the AppleScript runtime. */
  extraArgs?: Record<string, string>;
  timeoutMs?: number;
}

export interface BulkActionResult {
  messageId: string;
  status: string;
}

/**
 * Builds the bulk AppleScript body.
 *
 * Uses `«class mssg» id rowId of mailbox path of account id uuid` — a direct
 * O(1) specifier that avoids scanning mailbox message lists. The Envelope
 * Index ROWID equals Mail.app's internal message id.
 *
 * Input variables (bound by the caller via argv):
 *   idsArg     — newline-joined bare message-ids (no angle brackets)
 *   acctIdsArg — newline-joined account UUIDs (empty string for unresolved)
 *   mboxesArg  — newline-joined mailbox paths (e.g. "INBOX", "Folders/Amtrak")
 *   rowIdsArg  — newline-joined Envelope Index ROWIDs as decimal strings
 *   + any extraArgs (bound by runAppleScript before this body)
 */
export function buildBulkScript(action: string): string {
  return `
    set idsList to paragraphs of idsArg
    set acctIdsList to paragraphs of acctIdsArg
    set mboxesList to paragraphs of mboxesArg
    set rowIdsList to paragraphs of rowIdsArg

    set resultsList to {}

    tell application "Mail"
      repeat with i from 1 to (count of idsList)
        set theId to item i of idsList
        set theAcctId to item i of acctIdsList
        set theMbox to item i of mboxesList
        set theRowId to (item i of rowIdsList) as integer
        set foundMsg to missing value

        if theAcctId is not "" then
          try
            -- Full property chain required: local variable as container breaks «class» specifier.
            -- {(get ...)} wrapping coerces to list then back to a usable reference.
            set msgList to {(get «class mssg» id theRowId of mailbox theMbox of account id theAcctId)}
            set foundMsg to item 1 of msgList
          end try
        end if

        if foundMsg is missing value then
          set itemResult to "not found"
        else
          ${action}
        end if

        set end of resultsList to (theId & tab & itemResult)
      end repeat
    end tell

    set AppleScript's text item delimiters to linefeed
    set outStr to resultsList as string
    set AppleScript's text item delimiters to ""
    return outStr
  `;
}

/** Parses the newline-separated `id<TAB>status` records from buildBulkScript. */
export function parseBulkResults(raw: string): BulkActionResult[] {
  if (!raw.trim()) return [];
  return raw
    .split(RECORD_SEP)
    .filter((line) => line.length > 0)
    .map((record) => {
      const sepIdx = record.indexOf(FIELD_SEP);
      if (sepIdx === -1) return { messageId: record, status: "unknown" };
      return {
        messageId: record.slice(0, sepIdx),
        status: record.slice(sepIdx + FIELD_SEP.length),
      };
    });
}

/**
 * Applies an AppleScript action to many messages (by RFC message-id) in a
 * single osascript process. Resolves mailbox locations from the Envelope Index
 * up front and uses direct O(1) message specifiers — no mailbox scanning.
 */
export async function bulkApplyAction(
  opts: BulkActionOptions,
): Promise<BulkActionResult[]> {
  const { messageIds, action, extraArgs = {}, timeoutMs } = opts;
  if (messageIds.length === 0) return [];

  const bareIds = messageIds.map((id) => id.replace(/^<|>$/g, ""));
  const locations = await locateMessages(messageIds);

  const acctIdsList = messageIds.map((id) => locations.get(id)?.accountUuid ?? "");
  const mboxesList = messageIds.map((id) => locations.get(id)?.mailboxPath ?? "");
  const rowIdsList = messageIds.map((id) => String(locations.get(id)?.rowId ?? ""));

  const runArgs: { script: string; args: Record<string, string>; timeoutMs?: number } = {
    script: buildBulkScript(action),
    args: {
      idsArg: bareIds.join("\n"),
      acctIdsArg: acctIdsList.join("\n"),
      mboxesArg: mboxesList.join("\n"),
      rowIdsArg: rowIdsList.join("\n"),
      ...extraArgs,
    },
  };
  if (timeoutMs !== undefined) runArgs.timeoutMs = timeoutMs;

  const raw = await runAppleScript(runArgs);
  return parseBulkResults(raw);
}

export const __test = { buildBulkScript, parseBulkResults, FIELD_SEP, RECORD_SEP };
