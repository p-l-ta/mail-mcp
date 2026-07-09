import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { searchMessages } from "../lib/envelope-index.js";
import { bulkApplyAction } from "../lib/bulk-action.js";

const schema = {
  mailbox: z.string().optional().describe("Restrict to this exact mailbox name (matched against mailbox URL). At least one of mailbox or from is required."),
  from: z.string().optional().describe("Substring to match against the sender address or display name. At least one of mailbox or from is required."),
  account: z.string().optional().describe("Restrict to this account (substring match against mailbox URL host)."),
  limit: z.number().int().min(1).max(500).default(100).describe("Maximum number of messages to trash in one call."),
};

const ACTION = `delete foundMsg
        set itemResult to "ok"`;

export function register(server: McpServer): void {
  server.tool(
    "bulk_trash",
    "Move multiple messages to trash in one call — by mailbox, sender substring, or both. Queries the Envelope Index for matching IDs then trashes in a single batched AppleScript call.",
    schema,
    { title: "Bulk Trash", readOnlyHint: false, destructiveHint: true },
    async ({ mailbox, from, account, limit }) => {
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
        return { content: [{ type: "text", text: "0 messages trashed" }] };
      }
      const messageIds = hits.map((h) => h.messageId).filter((id): id is string => id != null);
      const results = await bulkApplyAction({ messageIds, action: ACTION, timeoutMs: 120_000 });
      const ok = results.filter((r) => r.status === "ok").length;
      const failed = results.filter((r) => r.status !== "ok").length;
      const summary = failed > 0 ? `${ok} trashed, ${failed} failed` : `${ok} messages trashed`;
      return { content: [{ type: "text", text: summary }] };
    },
  );
}
