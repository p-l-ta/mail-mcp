import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { runAppleScript } from "../lib/applescript.js";

const schema = {
  flagged: z.boolean().describe("Target flagged state to apply to every matching message."),
  mailbox: z.string().optional().describe("Restrict to this exact mailbox name. At least one of mailbox or from is required."),
  from: z.string().optional().describe("Substring to match against the sender field. At least one of mailbox or from is required."),
  account: z.string().optional().describe("Restrict to this account name."),
};

// Iterates explicitly rather than using a compound `whose` clause to ensure
// compatibility across different Mail.app versions.
const SCRIPT = `
  tell application "Mail"
    set wantFlagged to (theFlagged is "true")
    set changedCount to 0
    repeat with acct in accounts
      if theAcct is "" or (name of acct) contains theAcct then
        repeat with mb in mailboxes of acct
          if theMailbox is "" or (name of mb) is theMailbox then
            set msgs to messages of mb
            repeat with m in msgs
              if (flagged status of m) is not wantFlagged then
                if theSender is "" or (sender of m) contains theSender then
                  set flagged status of m to wantFlagged
                  set changedCount to changedCount + 1
                end if
              end if
            end repeat
          end if
        end repeat
      end if
    end repeat
    return (changedCount as string) & " messages updated"
  end tell
`;

export function register(server: McpServer): void {
  server.tool(
    "bulk_flag",
    "Flag or unflag multiple messages in one call — by mailbox, sender substring, or both. Far faster than calling set_message_flags per message.",
    schema,
    { title: "Bulk Flag", readOnlyHint: false, destructiveHint: false },
    async ({ flagged, mailbox, from, account }) => {
      if (!mailbox && !from) {
        return {
          content: [{ type: "text", text: "At least one of mailbox or from is required." }],
          isError: true,
        };
      }
      const result = await runAppleScript({
        script: SCRIPT,
        args: {
          theFlagged: flagged ? "true" : "false",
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
