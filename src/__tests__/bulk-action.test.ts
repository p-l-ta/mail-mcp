import { describe, it, expect } from "vitest";
import { __test } from "../lib/bulk-action.js";

const { buildBulkScript, parseBulkResults, FIELD_SEP, RECORD_SEP } = __test;

describe("buildBulkScript", () => {
  it("uses direct «class mssg» id specifier (no mailbox scanning)", () => {
    const script = buildBulkScript("");
    expect(script).toContain("«class mssg» id theRowId of mailbox theMbox of account id theAcctId");
    expect(script).not.toContain("paragraphs of usersArg");
    expect(script).not.toContain("repeat with m in");
    expect(script).not.toContain("whose message id is");
  });

  it("parses input lists with paragraphs of (newline-based)", () => {
    const script = buildBulkScript("");
    expect(script).toContain("set idsList to paragraphs of idsArg");
    expect(script).toContain("set acctIdsList to paragraphs of acctIdsArg");
    expect(script).toContain("set mboxesList to paragraphs of mboxesArg");
    expect(script).toContain("set rowIdsList to paragraphs of rowIdsArg");
  });

  it("converts rowId string to integer before use as specifier", () => {
    const script = buildBulkScript("");
    expect(script).toContain("(item i of rowIdsList) as integer");
  });

  it("embeds the given action inside the per-message branch", () => {
    const script = buildBulkScript('set itemResult to "ok"');
    expect(script).toContain('set itemResult to "ok"');
    expect(script).toContain("if foundMsg is missing value then");
    expect(script).toContain('set itemResult to "not found"');
  });

  it("wraps Mail operations in a tell block", () => {
    const script = buildBulkScript("");
    expect(script).toContain('tell application "Mail"');
    expect(script).toContain("end tell");
  });

  it("joins output records with tab and linefeed", () => {
    const script = buildBulkScript("");
    expect(script).toContain("theId & tab & itemResult");
    expect(script).toContain("set AppleScript's text item delimiters to linefeed");
  });

  it("skips the message lookup when acctId is empty", () => {
    const script = buildBulkScript("");
    expect(script).toContain('if theAcctId is not "" then');
  });
});

describe("parseBulkResults", () => {
  it("parses tab-separated id/status records joined by newlines", () => {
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

  it("filters empty lines (trailing newline from AppleScript output)", () => {
    const raw = `<a@x>${FIELD_SEP}ok\n`;
    expect(parseBulkResults(raw)).toHaveLength(1);
  });

  it("falls back to 'unknown' status when a record has no tab separator", () => {
    expect(parseBulkResults("malformed")).toEqual([
      { messageId: "malformed", status: "unknown" },
    ]);
  });
});
