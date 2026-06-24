import { describe, it, expect } from "vitest";
import { __test } from "../lib/bulk-action.js";

const { buildBulkScript, parseBulkResults, FIELD_SEP, RECORD_SEP } = __test;

describe("buildBulkScript", () => {
  it("embeds the given action inside the per-message branch", () => {
    const script = buildBulkScript('set itemResult to "ok"');
    expect(script).toContain('set itemResult to "ok"');
    expect(script).toContain("if foundMsg is missing value then");
    expect(script).toContain('set itemResult to "not found"');
  });

  it("splits id/user/mailbox argv lists using the field separator", () => {
    const script = buildBulkScript("");
    expect(script).toContain("every text item of idsArg");
    expect(script).toContain("every text item of usersArg");
    expect(script).toContain("every text item of mboxesArg");
  });

  it("only runs the brute-force scan when at least one user is unresolved", () => {
    const script = buildBulkScript("");
    expect(script).toContain("if (count of neededIds) > 0 then");
  });
});

describe("parseBulkResults", () => {
  it("parses id/status records joined by the record separator", () => {
    const raw = [`<a@x>${FIELD_SEP}ok`, `<b@x>${FIELD_SEP}not found`].join(RECORD_SEP);
    expect(parseBulkResults(raw)).toEqual([
      { messageId: "<a@x>", status: "ok" },
      { messageId: "<b@x>", status: "not found" },
    ]);
  });

  it("returns an empty array for blank input", () => {
    expect(parseBulkResults("")).toEqual([]);
    expect(parseBulkResults("   ")).toEqual([]);
  });

  it("falls back to 'unknown' status when a record has no field separator", () => {
    expect(parseBulkResults("malformed")).toEqual([
      { messageId: "malformed", status: "unknown" },
    ]);
  });
});
