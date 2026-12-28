import { extractCode } from "./utils";

describe("German codes", () => {
  test("Codes after 'lautet' or 'ist'", () => {
    expect(extractCode("Dein Code lautet: 4829")).toBe("4829");
    expect(extractCode("Ihr Code ist 4829. Gültig bis 10:45 Uhr.")).toBe("4829");
    expect(extractCode("Ihr Einmalpasswort ist 4829")).toBe("4829");
    expect(extractCode("Dein TAN für die Überweisung über 25,00 EUR lautet 4829")).toBe("4829");
  });

  test("Codes that were already found", () => {
    expect(extractCode("Ihr Bestätigungscode lautet 482913.")).toBe("482913");
    expect(extractCode("Ihr PayPal-Sicherheitscode lautet: 482913. Er ist 10 Minuten gültig.")).toBe("482913");
    expect(extractCode("G-482913 ist dein Google-Bestätigungscode.")).toBe("482913");
  });

  test("No code inside words that end in 'ist'", () => {
    expect(extractCode("Die Liste 4829 wurde geteilt.")).toBeNull();
  });

  test("No code from 'ist' or 'lautet' without a code word", () => {
    expect(extractCode("Der Preis ist 199,00 EUR")).toBeNull();
    expect(extractCode("Ihre Wartezeit ist 120 Minuten")).toBeNull();
    expect(extractCode("Abfahrt ist 1430")).toBeNull();
    expect(extractCode("Der Abstand ist 1430 Meter")).toBeNull();
    expect(extractCode("Der Code kommt gleich. Ihre Wartezeit ist 120 Minuten")).toBeNull();
  });
});
