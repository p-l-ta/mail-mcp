import { runAppleScript } from "./applescript.js";
import { locateMessages } from "./locate.js";

// AppleScript control characters (char 31 / char 30) are silently dropped when
// used as text item delimiters. Use newline for joining input lists (parsed
// with `paragraphs of` — a native AS construct) and tab as the within-record
// field separator (a standard AS constant, safe in message IDs and statuses).
const INPUT_SEP = "\n";
const RECORD_SEP = "\n";
const FIELD_SEP = "\t";

export interface BulkActionOptions {
  /** RFC message-ids (with or without angle brackets) to act on. */
  messageIds: string[];
  /**
   * AppleScript snippet executed once `foundMsg` is bound (or known missing).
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
 * Builds the single AppleScript that resolves and acts on every message in
 * one osascript invocation — targeted lookup (via the Envelope Index) where
 * the location is known, falling back to one brute-force account/mailbox
 * scan (shared across all unresolved ids) otherwise.
 */
export function buildBulkScript(action: string): string {
  return `
    set idsList to paragraphs of idsArg
    set usersList to paragraphs of usersArg
    set mboxesList to paragraphs of mboxesArg

    set neededIds to {}
    repeat with i from 1 to (count of idsList)
      if (item i of usersList) is "" then set end of neededIds to (item i of idsList)
    end repeat

    set foundIds to {}
    set foundRefs to {}
    set resultsList to {}

    tell application "Mail"
      if (count of neededIds) > 0 then
        repeat with acct in accounts
          repeat with mb in mailboxes of acct
            repeat with m in (messages of mb)
              set mid to (message id of m)
              if neededIds contains mid then
                set end of foundIds to mid
                set end of foundRefs to m
              end if
            end repeat
          end repeat
        end repeat
      end if

      repeat with i from 1 to (count of idsList)
        set theId to item i of idsList
        set theUser to item i of usersList
        set theMbox to item i of mboxesList
        set foundMsg to missing value

        if theUser is not "" then
          try
            set acctMatches to (every account whose user name is theUser)
            if (count of acctMatches) > 0 then
              set acct to item 1 of acctMatches
              set mb to mailbox theMbox of acct
              set candidates to (messages of mb whose message id is theId)
              if (count of candidates) > 0 then set foundMsg to item 1 of candidates
            end if
          end try
        end if

        if foundMsg is missing value then
          repeat with j from 1 to (count of foundIds)
            if (item j of foundIds) is theId then
              set foundMsg to item j of foundRefs
              exit repeat
            end if
          end repeat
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
 * single osascript process — batch-resolving mailbox locations from the
 * Envelope Index up front instead of spawning one process per message.
 */
export async function bulkApplyAction(
  opts: BulkActionOptions,
): Promise<BulkActionResult[]> {
  const { messageIds, action, extraArgs = {}, timeoutMs } = opts;
  if (messageIds.length === 0) return [];

  const bareIds = messageIds.map((id) => id.replace(/^<|>$/g, ""));
  const locations = await locateMessages(messageIds);

  const usersList = messageIds.map((id) => locations.get(id)?.userName ?? "");
  const mboxesList = messageIds.map((id) => locations.get(id)?.mailboxPath ?? "");

  const runArgs: { script: string; args: Record<string, string>; timeoutMs?: number } = {
    script: buildBulkScript(action),
    args: {
      idsArg: bareIds.join(INPUT_SEP),
      usersArg: usersList.join(INPUT_SEP),
      mboxesArg: mboxesList.join(INPUT_SEP),
      ...extraArgs,
    },
  };
  if (timeoutMs !== undefined) runArgs.timeoutMs = timeoutMs;

  const raw = await runAppleScript(runArgs);
  return parseBulkResults(raw);
}

export const __test = { buildBulkScript, parseBulkResults, FIELD_SEP, INPUT_SEP, RECORD_SEP };
