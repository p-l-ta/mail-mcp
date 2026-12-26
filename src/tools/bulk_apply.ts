import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { parseFlagColor, FLAG_COLORS } from "../lib/flag-colors.js";
import { bulkApplyAction } from "../lib/bulk-action.js";

const OPS = ["mark_read", "mark_unread", "flag", "unflag", "trash", "move"] as const;
type Op = (typeof OPS)[number];

const schema = {
  message_ids: z
    .array(z.string())
    .min(1)
    .max(200)
    .describe("RFC message-ids (with or without angle brackets) from search/list results"),
  op: z.enum(OPS).describe(
    "Action to apply to every message: mark_read, mark_unread, flag, unflag, trash, or move (move requires destination_mailbox)",
  ),
  flag_color: z
    .string()
    .optional()
    .describe(`Optional color for op 'flag' (${FLAG_COLORS.join(", ")} or index 0-6).`),
  destination_mailbox: z
    .string()
    .optional()
    .describe("Required when op is 'move'. Exact mailbox name from list_accounts_and_mailboxes."),
  destination_account: z
    .string()
    .optional()
    .describe("Account name to disambiguate if multiple accounts share the destination mailbox name"),
};

export function buildAction(op: Op, flagIndex?: number): string {
  switch (op) {
    case "mark_read":
      return `set read status of foundMsg to true\n        set itemResult to "ok"`;
    case "mark_unread":
      return `set read status of foundMsg to false\n        set itemResult to "ok"`;
    case "flag":
      if (flagIndex !== undefined) return `set flag index of foundMsg to ${flagIndex}\n        set itemResult to "ok"`;
      return `set flagged status of foundMsg to true\n        set itemResult to "ok"`;
    case "unflag":
      return `set flagged status of foundMsg to false\n        set itemResult to "ok"`;
    case "trash":
      return `delete foundMsg\n        set itemResult to "ok"`;
    case "move":
      return `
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
  }
}

export function register(server: McpServer): void {
  server.tool(
    "bulk_apply",
    "Apply one action (mark_read, mark_unread, flag, unflag, trash, or move) to a list of messages by RFC message-id, in a single batched call — far faster than calling set_message_flags/trash_email/move_email once per message.",
    schema,
    { title: "Bulk Apply", readOnlyHint: false, destructiveHint: true },
    async ({ message_ids, op, flag_color, destination_mailbox, destination_account }) => {
      const flagIndex = flag_color !== undefined ? parseFlagColor(flag_color) : undefined;
      if (flag_color !== undefined && flagIndex === null) {
        return { content: [{ type: "text", text: `Unknown flag_color "${flag_color}". Use one of: ${FLAG_COLORS.join(", ")}.` }], isError: true };
      }
      if (op === "move" && !destination_mailbox) {
        return {
          content: [{ type: "text", text: "destination_mailbox is required when op is 'move'." }],
          isError: true,
        };
      }
      const extraArgs =
        op === "move"
          ? { destMailbox: destination_mailbox ?? "", destAcct: destination_account ?? "" }
          : undefined;
      const results = await bulkApplyAction({
        messageIds: message_ids,
        action: buildAction(op, flagIndex ?? undefined),
        ...(extraArgs && { extraArgs }),
        timeoutMs: 120_000,
      });
      return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
    },
  );
}

export const __test = { buildAction };
