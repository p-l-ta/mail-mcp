import { describe, it, expect } from "vitest";
import { flagName, parseFlagColor } from "../lib/flag-colors.js";
import { buildSearchSql } from "../lib/envelope-index.js";
import { __test as flags } from "../tools/flags.js";
import { __test as apply } from "../tools/bulk_apply.js";

describe("flag colors", () => {
  it("maps indexes to names", () => {
    expect(flagName(0)).toBe("red");
    expect(flagName(1)).toBe("orange");
    expect(flagName(6)).toBe("gray");
    expect(flagName(7)).toBeNull();
    expect(flagName(null)).toBeNull();
  });
  it("parses names, grey spelling, and indexes", () => {
    expect(parseFlagColor("Orange")).toBe(1);
    expect(parseFlagColor("grey")).toBe(6);
    expect(parseFlagColor("4")).toBe(4);
    expect(parseFlagColor(2)).toBe(2);
    expect(parseFlagColor("pink")).toBeNull();
    expect(parseFlagColor("9")).toBeNull();
  });
  it("search SQL filters and selects flag_color", () => {
    const sql = buildSearchSql({ limit: 5, flag_color: 1 });
    expect(sql).toContain("m.flag_color = 1");
    expect(sql).toContain("m.flag_color                             AS flag_color");
  });
  it("set_message_flags emits flag index", () => {
    expect(flags.buildAction({ flagIndex: 3 })).toContain("set flag index of foundMsg to 3");
  });
  it("bulk_apply flag uses flag index when a color is given", () => {
    expect(apply.buildAction("flag", 2)).toContain("set flag index of foundMsg to 2");
    expect(apply.buildAction("flag")).toContain("set flagged status of foundMsg to true");
  });
});
