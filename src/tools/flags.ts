import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { parseFlagColor, FLAG_COLORS } from "../lib/flag-colors.js";
import { findMessageAndAct, MESSAGE_NOT_FOUND } from "../lib/find-message.js";

const schema = {
  message_id: z.string(),
  read: z.boolean().optional(),
  flagged: z.boolean().optional(),
  flag_color: z.string().optional().describe(`Flag the message with this color (${FLAG_COLORS.join(", ")} or index 0-6). Implies flagged.`),
};

export function buildAction(opts: { read?: boolean; flagged?: boolean; flagIndex?: number }): string {
  const ops: string[] = [];
  if (opts.read !== undefined) ops.push(`set read status of foundMsg to ${opts.read}`);
  if (opts.flagIndex !== undefined) ops.push(`set flag index of foundMsg to ${opts.flagIndex}`);
  else if (opts.flagged !== undefined) ops.push(`set flagged status of foundMsg to ${opts.flagged}`);
  return `
    ${ops.join("\n    ")}
    return "ok"
  `;
}

export function register(server: McpServer): void {
  server.tool(
    "set_message_flags",
    "Set read status, flagged status, and/or flag color on a message identified by RFC message-id.",
    schema,
    { title: "Set Message Flags", readOnlyHint: false, destructiveHint: false },
    async ({ message_id, read, flagged, flag_color }) => {
      const flagIndex = flag_color !== undefined ? parseFlagColor(flag_color) : undefined;
      if (flag_color !== undefined && flagIndex === null) {
        return { content: [{ type: "text", text: `Unknown flag_color "${flag_color}". Use one of: ${FLAG_COLORS.join(", ")}.` }], isError: true };
      }
      if (read === undefined && flagged === undefined && flagIndex === undefined) {
        return { content: [{ type: "text", text: "No-op (no flags supplied)" }] };
      }
      const action = buildAction({
        ...(read !== undefined && { read }),
        ...(flagged !== undefined && { flagged }),
        ...(flagIndex != null && { flagIndex }),
      });
      const result = await findMessageAndAct({
        messageId: message_id,
        action,
      });
      if (result === MESSAGE_NOT_FOUND) {
        return {
          content: [{ type: "text", text: `No message found with id ${message_id}` }],
          isError: true,
        };
      }
      return { content: [{ type: "text", text: result }] };
    },
  );
}

export const __test = { buildAction };
