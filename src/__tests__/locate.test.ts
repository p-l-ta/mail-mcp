import { describe, it, expect } from "vitest";
import { parseMailboxUrl } from "../lib/locate.js";

describe("parseMailboxUrl", () => {
  it("parses a UUID-based iCloud URL (modern macOS format)", () => {
    expect(
      parseMailboxUrl("imap://4199947E-2EBA-43D6-B36A-D44EBE8D2E73/INBOX"),
    ).toEqual({
      accountUuid: "4199947E-2EBA-43D6-B36A-D44EBE8D2E73",
      mailboxPath: "INBOX",
    });
  });

  it("parses a UUID-based URL with a nested mailbox path", () => {
    expect(
      parseMailboxUrl("imap://4199947E-2EBA-43D6-B36A-D44EBE8D2E73/Folders/Amtrak"),
    ).toEqual({
      accountUuid: "4199947E-2EBA-43D6-B36A-D44EBE8D2E73",
      mailboxPath: "Folders/Amtrak",
    });
  });

  it("decodes percent-encoded mailbox names", () => {
    expect(
      parseMailboxUrl("imap://4199947E-2EBA-43D6-B36A-D44EBE8D2E73/Folders/House/305%20Blaine"),
    ).toEqual({
      accountUuid: "4199947E-2EBA-43D6-B36A-D44EBE8D2E73",
      mailboxPath: "Folders/House/305 Blaine",
    });
  });

  it("also handles user@host format (e.g. EWS/Exchange accounts)", () => {
    // hostname becomes accountUuid; callers use `account id` which may not match
    // for user@host accounts, but the URL is still parseable
    expect(
      parseMailboxUrl("ews://bob@corp.com@mail.corp.com/folders/Inbox"),
    ).toEqual({
      accountUuid: "mail.corp.com",
      mailboxPath: "folders/Inbox",
    });
  });

  it("returns null for local On-My-Mac mailboxes", () => {
    expect(parseMailboxUrl("local-mailboxes:///INBOX")).toBeNull();
    expect(parseMailboxUrl("local:///INBOX")).toBeNull();
    expect(parseMailboxUrl("file:///Users/me/Library/Mail/INBOX")).toBeNull();
  });

  it("returns null for malformed URLs", () => {
    expect(parseMailboxUrl("not a url")).toBeNull();
    expect(parseMailboxUrl("")).toBeNull();
  });

  it("returns null when path is empty", () => {
    expect(parseMailboxUrl("imap://4199947E-2EBA-43D6-B36A-D44EBE8D2E73")).toBeNull();
    expect(parseMailboxUrl("imap://4199947E-2EBA-43D6-B36A-D44EBE8D2E73/")).toBeNull();
  });
});
