import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { runAppleScript } from "../lib/applescript.js";

const schema = {
  destination_mailbox: z.string().describe("Exact mailbox name from list_accounts_and_mailboxes (slash-pathed for nested, e.g. 'Folders/Amtrak')"),
  destination_account: z.string().optional().describe("Account name to disambiguate if multiple accounts share the destination mailbox name"),
  mailbox: z.string().optional().describe("Restrict source to this exact mailbox name. At least one of mailbox or from is required."),
  from: z.string().optional().describe("Substring to match against the sender field. At least one of mailbox or from is required."),
  account: z.string().optional().describe("Restrict source to this account name."),
};

// Resolves the destination mailbox once, then collects matches into a list
// before moving — moving while iterating Mail.app's live `messages of mb`
// list is unreliable.
const SCRIPT = `
  tell application "Mail"
    set destMb to missing value
    repeat with acct2 in accounts
      if destAcct is "" or (name of acct2) contains destAcct then
        try
          set destMb to mailbox destMailbox of acct2
          exit repeat
        end try
      end if
    end repeat
    if destMb is missing value then return "destination not found"

    set toMove to {}
    repeat with acct in accounts
      if theAcct is "" or (name of acct) contains theAcct then
        repeat with mb in mailboxes of acct
          if theMailbox is "" or (name of mb) is theMailbox then
            repeat with m in (messages of mb)
              if theSender is "" or (sender of m) contains theSender then
                set end of toMove to m
              end if
            end repeat
          end if
        end repeat
      end if
    end repeat
    repeat with m in toMove
      move m to destMb
    end repeat
    return ((count of toMove) as string) & " messages moved"
  end tell
`;

export function register(server: McpServer): void {
  server.tool(
    "bulk_move",
    "Move multiple messages to a destination mailbox in one call — by mailbox, sender substring, or both. Far faster than calling move_email per message.",
    schema,
    { title: "Bulk Move", readOnlyHint: false, destructiveHint: false },
    async ({ destination_mailbox, destination_account, mailbox, from, account }) => {
      if (!mailbox && !from) {
        return {
          content: [{ type: "text", text: "At least one of mailbox or from is required." }],
          isError: true,
        };
      }
      const result = await runAppleScript({
        script: SCRIPT,
        args: {
          destMailbox: destination_mailbox,
          destAcct: destination_account ?? "",
          theMailbox: mailbox ?? "",
          theSender: from ?? "",
          theAcct: account ?? "",
        },
        timeoutMs: 120_000,
      });
      return { content: [{ type: "text", text: result }] };
    },
  );
}
