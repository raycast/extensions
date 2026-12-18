import { pickDefaultSelection } from "./selection";

const at = (time: string) => new Date(`2026-12-18T${time}`).getTime();

describe("pickDefaultSelection", () => {
  test("returns undefined without codes or links", () => {
    expect(pickDefaultSelection([], [])).toBeUndefined();
  });

  test("selects the newest code", () => {
    const codes = [
      { id: "imessage-a", date: at("09:00:00") },
      { id: "email-b", date: at("09:05:00") },
      { id: "imessage-c", date: at("09:01:00") },
    ];
    expect(pickDefaultSelection(codes, [])).toBe("email-b");
  });

  test("selects the newest link when there is no code", () => {
    const links = [
      { id: "link-email-a", date: at("09:00:00") },
      { id: "link-email-b", date: at("09:02:00") },
    ];
    expect(pickDefaultSelection([], links)).toBe("link-email-b");
  });

  test("prefers the code when a message holds both a code and a link", () => {
    const codes = [{ id: "email-a", date: at("09:00:00") }];
    const links = [{ id: "link-email-a", date: at("09:00:00") }];
    expect(pickDefaultSelection(codes, links)).toBe("email-a");
  });

  test("selects a link from a newer message", () => {
    const codes = [{ id: "imessage-a", date: at("09:00:00") }];
    const links = [{ id: "link-email-b", date: at("09:00:01") }];
    expect(pickDefaultSelection(codes, links)).toBe("link-email-b");
  });

  test("selects a code from a newer message over an older link", () => {
    const codes = [{ id: "imessage-b", date: at("09:00:01") }];
    const links = [{ id: "link-email-a", date: at("09:00:00") }];
    expect(pickDefaultSelection(codes, links)).toBe("imessage-b");
  });

  test("ranks an unparseable date below every real date", () => {
    const codes = [
      { id: "email-broken", date: NaN },
      { id: "email-ok", date: at("08:00:00") },
    ];
    expect(pickDefaultSelection(codes, [])).toBe("email-ok");
    expect(pickDefaultSelection([{ id: "email-broken", date: NaN }], [])).toBe("email-broken");
    expect(pickDefaultSelection(codes, [{ id: "link-email-x", date: NaN }])).toBe("email-ok");
  });
});
