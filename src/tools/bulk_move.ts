import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchMessages } from "../lib/envelope-index.js";
import { bulkApplyAction } from "../lib/bulk-action.js";

const schema = {
  destination_mailbox: z.string().describe("Exact mailbox name from list_accounts_and_mailboxes (slash-pathed for nested, e.g. 'Folders/Amtrak')"),
  destination_account: z.string().optional().describe("Account name to disambiguate if multiple accounts share the destination mailbox name"),
  mailbox: z.string().optional().describe("Restrict source to this mailbox name (matched against mailbox URL). At least one of mailbox or from is required."),
  from: z.string().optional().describe("Substring to match against the sender address or display name. At least one of mailbox or from is required."),
  account: z.string().optional().describe("Restrict source to this account (substring match against mailbox URL host)."),
  limit: z.number().int().min(1).max(500).default(100).describe("Maximum number of messages to move in one call."),
};

const ACTION = `
        set destMb to missing value
        repeat with acct2 in accounts
          if destAcct is "" or (name of acct2) contains destAcct then
            try
              set destMb to mailbox destMailbox of acct2
              exit repeat
            end try
          end if
        end repeat
        if destMb is missing value then
          set itemResult to "destination not found"
        else
          move foundMsg to destMb
          set itemResult to "ok"
        end if
      `;

export function register(server: McpServer): void {
  server.tool(
    "bulk_move",
    "Move multiple messages to a destination mailbox in one call — by mailbox, sender substring, or both. Queries the Envelope Index for matching IDs then moves in a single batched AppleScript call.",
    schema,
    { title: "Bulk Move", readOnlyHint: false, destructiveHint: false },
    async ({ destination_mailbox, destination_account, mailbox, from, account, limit }) => {
      if (!mailbox && !from) {
        return {
          content: [{ type: "text", text: "At least one of mailbox or from is required." }],
          isError: true,
        };
      }
      const hits = await searchMessages({
        ...(from && { from }),
        ...(mailbox && { account: mailbox }),
        ...(account && !mailbox && { account }),
        limit,
      });
      if (hits.length === 0) {
        return { content: [{ type: "text", text: "0 messages moved" }] };
      }
      const messageIds = hits.map((h) => h.messageId).filter((id): id is string => id != null);
      const results = await bulkApplyAction({
        messageIds,
        action: ACTION,
        extraArgs: {
          destMailbox: destination_mailbox,
          destAcct: destination_account ?? "",
        },
        timeoutMs: 120_000,
      });
      const ok = results.filter((r) => r.status === "ok").length;
      const failed = results.filter((r) => r.status !== "ok").length;
      const summary = failed > 0 ? `${ok} moved, ${failed} failed` : `${ok} messages moved`;
      return { content: [{ type: "text", text: summary }] };
    },
  );
}
