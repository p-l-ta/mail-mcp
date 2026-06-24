import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { runAppleScript } from "../lib/applescript.js";

const schema = {
  mailbox: z.string().optional().describe("Restrict to this exact mailbox name. At least one of mailbox or from is required."),
  from: z.string().optional().describe("Substring to match against the sender field. At least one of mailbox or from is required."),
  account: z.string().optional().describe("Restrict to this account name."),
};

// Collects matches into a list first, then deletes after the scan — deleting
// while iterating Mail.app's live `messages of mb` list is unreliable.
const SCRIPT = `
  tell application "Mail"
    set toTrash to {}
    repeat with acct in accounts
      if theAcct is "" or (name of acct) contains theAcct then
        repeat with mb in mailboxes of acct
          if theMailbox is "" or (name of mb) is theMailbox then
            repeat with m in (messages of mb)
              if theSender is "" or (sender of m) contains theSender then
                set end of toTrash to m
              end if
            end repeat
          end if
        end repeat
      end if
    end repeat
    repeat with m in toTrash
      delete m
    end repeat
    return ((count of toTrash) as string) & " messages trashed"
  end tell
`;

export function register(server: McpServer): void {
  server.tool(
    "bulk_trash",
    "Move multiple messages to trash in one call — by mailbox, sender substring, or both. Far faster than calling trash_email per message.",
    schema,
    { title: "Bulk Trash", readOnlyHint: false, destructiveHint: true },
    async ({ mailbox, from, account }) => {
      if (!mailbox && !from) {
        return {
          content: [{ type: "text", text: "At least one of mailbox or from is required." }],
          isError: true,
        };
      }
      const result = await runAppleScript({
        script: SCRIPT,
        args: {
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
