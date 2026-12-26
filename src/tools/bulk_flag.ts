import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { parseFlagColor, FLAG_COLORS } from "../lib/flag-colors.js";
import { searchMessages } from "../lib/envelope-index.js";
import { bulkApplyAction } from "../lib/bulk-action.js";

const schema = {
  flagged: z.boolean().describe("Target flagged state to apply to every matching message."),
  flag_color: z.string().optional().describe(`When flagging, use this color (${FLAG_COLORS.join(", ")} or index 0-6). Ignored when flagged is false.`),
  mailbox: z.string().optional().describe("Restrict to this exact mailbox name (matched against mailbox URL). At least one of mailbox or from is required."),
  from: z.string().optional().describe("Substring to match against the sender address or display name. At least one of mailbox or from is required."),
  account: z.string().optional().describe("Restrict to this account (substring match against mailbox URL host)."),
  limit: z.number().int().min(1).max(500).default(100).describe("Maximum number of messages to update in one call."),
};

export function register(server: McpServer): void {
  server.tool(
    "bulk_flag",
    "Flag or unflag multiple messages in one call — by mailbox, sender substring, or both. Queries the Envelope Index for matching IDs then updates in a single batched AppleScript call.",
    schema,
    { title: "Bulk Flag", readOnlyHint: false, destructiveHint: false },
    async ({ flagged, flag_color, mailbox, from, account, limit }) => {
      const flagIndex = flag_color !== undefined ? parseFlagColor(flag_color) : undefined;
      if (flag_color !== undefined && flagIndex === null) {
        return { content: [{ type: "text", text: `Unknown flag_color "${flag_color}". Use one of: ${FLAG_COLORS.join(", ")}.` }], isError: true };
      }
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
        return { content: [{ type: "text", text: "0 messages updated" }] };
      }
      const messageIds = hits.map((h) => h.messageId).filter((id): id is string => id != null);
      const action = flagged && flagIndex != null
        ? `set flag index of foundMsg to ${flagIndex}
        set itemResult to "ok"`
        : `set flagged status of foundMsg to ${flagged}
        set itemResult to "ok"`;
      const results = await bulkApplyAction({ messageIds, action, timeoutMs: 120_000 });
      const ok = results.filter((r) => r.status === "ok").length;
      const failed = results.filter((r) => r.status !== "ok").length;
      const label = flagged ? "flagged" : "unflagged";
      const summary = failed > 0 ? `${ok} ${label}, ${failed} failed` : `${ok} messages ${label}`;
      return { content: [{ type: "text", text: summary }] };
    },
  );
}
