import { describe, it, expect } from "vitest";
import { __test } from "../tools/bulk_apply.js";

const { buildAction } = __test;

describe("bulk_apply.buildAction", () => {
  it("marks read", () => {
    const s = buildAction("mark_read");
    expect(s).toContain("set read status of foundMsg to true");
    expect(s).toContain('set itemResult to "ok"');
  });

  it("marks unread", () => {
    expect(buildAction("mark_unread")).toContain("set read status of foundMsg to false");
  });

  it("flags and unflags", () => {
    expect(buildAction("flag")).toContain("set flagged status of foundMsg to true");
    expect(buildAction("unflag")).toContain("set flagged status of foundMsg to false");
  });

  it("trashes", () => {
    expect(buildAction("trash")).toContain("delete foundMsg");
  });

  it("moves to a resolved destination mailbox", () => {
    const s = buildAction("move");
    expect(s).toContain("mailbox destMailbox of acct2");
    expect(s).toContain("move foundMsg to destMb");
    expect(s).toContain('"destination not found"');
  });
});
