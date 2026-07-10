import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { locateEnvelopeIndex, querySqlite } from "../lib/envelope-index.js";

const schema = {
  mailbox: z.string().optional().describe("Mailbox name or URL substring to restrict to (e.g. 'INBOX', 'Amtrak'). When omitted, covers all non-system mailboxes (see include_system_mailboxes)."),
  account: z.string().optional().describe("Account host/name substring to restrict to"),
  include_system_mailboxes: z.boolean().default(false).describe("When true, include Deleted Messages, Junk, Sent Messages, and Drafts in unscoped queries. Has no effect when mailbox is specified."),
  limit: z.number().int().min(1).max(500).default(50).describe("Max senders to return, ordered by message count desc"),
};

// System mailboxes excluded from unscoped queries — their counts are misleading
// after a cleanup because deleted/junk mail inflates sender totals.
const SYSTEM_MAILBOX_PATTERNS = [
  "Deleted%20Messages",
  "Junk",
  "Sent%20Messages",
  "Drafts",
];

interface SenderRow {
  sender_address: string | null;
  sender_name: string | null;
  message_count: number;
  unread_count: number;
  last_received: number | null;
}

function sqlEscape(v: string): string {
  return v.replace(/'/g, "''");
}

export function buildSql(
  mailbox?: string,
  account?: string,
  limit = 50,
  includeSystemMailboxes = false,
): string {
  const where: string[] = ["m.deleted = 0"];
  if (mailbox) {
    // Encode spaces so "Other Inbox" matches "Other%20Inbox" in the URL.
    where.push(`mb.url LIKE '%${sqlEscape(mailbox.replace(/ /g, "%20"))}%'`);
  } else if (!includeSystemMailboxes) {
    for (const pat of SYSTEM_MAILBOX_PATTERNS) {
      where.push(`mb.url NOT LIKE '%/${pat}%'`);
    }
  }
  if (account) where.push(`mb.url LIKE '%${sqlEscape(account)}%'`);
  return `
    SELECT
      a.address                                        AS sender_address,
      a.comment                                        AS sender_name,
      COUNT(*)                                         AS message_count,
      SUM(CASE WHEN m.read = 0 THEN 1 ELSE 0 END)     AS unread_count,
      MAX(m.date_received)                             AS last_received
    FROM messages m
    LEFT JOIN addresses a  ON a.ROWID = m.sender
    LEFT JOIN mailboxes mb ON mb.ROWID = m.mailbox
    WHERE ${where.join(" AND ")}
    GROUP BY a.address, a.comment
    ORDER BY message_count DESC
    LIMIT ${Math.max(1, Math.floor(limit))};
  `;
}

export function register(server: McpServer): void {
  server.tool(
    "list_senders",
    "Return a grouped count of senders across mailboxes — who sends how many messages, how many are unread, and when the last arrived. By default excludes Deleted Messages, Junk, Sent, and Drafts so counts reflect live mail only. Ideal for identifying bulk senders and noise.",
    schema,
    { title: "List Senders", readOnlyHint: true, destructiveHint: false },
    async ({ mailbox, account, include_system_mailboxes, limit }) => {
      const dbPath = await locateEnvelopeIndex();
      const sql = buildSql(mailbox, account, limit, include_system_mailboxes);
      const rows = await querySqlite<SenderRow>(dbPath, sql);
      const result = rows.map((r) => ({
        address: r.sender_address,
        name: r.sender_name || null,
        count: Number(r.message_count),
        unread: Number(r.unread_count),
        lastReceived: r.last_received ? new Date(r.last_received * 1000).toISOString() : null,
      }));
      return {
        content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
      };
    },
  );
}

export const __test = { buildSql };
