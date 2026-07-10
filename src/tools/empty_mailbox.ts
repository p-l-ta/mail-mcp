import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchMessages } from "../lib/envelope-index.js";
import { bulkApplyAction } from "../lib/bulk-action.js";

const schema = {
  mailbox_name: z.string().describe("Exact mailbox name to empty (e.g. 'Junk', 'Deleted Messages', 'Other Inbox'). Use list_accounts_and_mailboxes for exact names."),
  account: z.string().optional().describe("Account name to disambiguate when the same mailbox name exists in multiple accounts"),
};

// Uses SQL → bulkApplyAction so each message is deleted via direct O(1) ROWID
// lookup instead of iterating the full mailbox (which hangs on large mailboxes).
const DELETE_ACTION = `delete foundMsg\nset itemResult to "ok"`;

export function register(server: McpServer): void {
  server.tool(
    "empty_mailbox",
    "Delete every message in a mailbox at once — moves to Deleted Messages, or permanently removes if the mailbox is already Deleted Messages/Trash. Use for Junk, Trash, or bulk-cleanup folders.",
    schema,
    { title: "Empty Mailbox", readOnlyHint: false, destructiveHint: true },
    async ({ mailbox_name, account }) => {
      const allHits = await searchMessages({ account: mailbox_name, limit: 10_000 });
      const hits = account
        ? allHits.filter((h) => (h.mailboxUrl ?? "").toLowerCase().includes(account.toLowerCase()))
        : allHits;

      if (hits.length === 0) {
        return {
          content: [{ type: "text", text: "0 messages deleted (mailbox not found or already empty)" }],
        };
      }

      const messageIds = hits.map((h) => h.messageId).filter((id): id is string => id != null);
      const results = await bulkApplyAction({
        messageIds,
        action: DELETE_ACTION,
        timeoutMs: 120_000,
      });

      const ok = results.filter((r) => r.status === "ok").length;
      const failed = results.filter((r) => r.status !== "ok").length;
      const summary = failed > 0 ? `${ok} deleted, ${failed} failed` : `${ok} messages deleted`;
      return { content: [{ type: "text", text: summary }] };
    },
  );
}
