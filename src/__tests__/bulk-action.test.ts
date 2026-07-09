import { describe, it, expect } from "vitest";
import { __test } from "../lib/bulk-action.js";

const { buildBulkScript, parseBulkResults, FIELD_SEP, INPUT_SEP, RECORD_SEP } = __test;

describe("buildBulkScript", () => {
  it("splits input lists with paragraphs of (newline-based, no text item delimiters)", () => {
    const script = buildBulkScript("");
    expect(script).toContain("set idsList to paragraphs of idsArg");
    expect(script).toContain("set usersList to paragraphs of usersArg");
    expect(script).toContain("set mboxesList to paragraphs of mboxesArg");
    expect(script).not.toContain("text item delimiters to FS");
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

  it("only runs the brute-force scan when at least one user is unresolved", () => {
    const script = buildBulkScript("");
    expect(script).toContain("if (count of neededIds) > 0 then");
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

  it("INPUT_SEP is newline so IDs joined for argv are newline-separated", () => {
    expect(INPUT_SEP).toBe("\n");
  });
});
