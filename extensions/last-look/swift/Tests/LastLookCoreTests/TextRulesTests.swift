import Testing

@testable import LastLookCore

@Test func phones() {
  #expect(TextRules.phones("DM 55501 23456") == ["55501 23456"])
  #expect(TextRules.phones("+1 (415) 867-5309").count == 1)
  #expect(TextRules.phones("2026-12-22 and 22/12/2026 and 2025 - 2026").isEmpty)
}

@Test func dummies() {
  for bad in ["12345 67890", "00000 00000", "Lorem ipsum dolor", "Venue: TBD", "Your name here", "XXXXX"] {
    #expect(!TextRules.dummyText(bad).isEmpty, "\(bad)")
  }
  for good in [
    "55501 23456", "Raised 1,000,000", "Every contribution can make a difference", "You are here",
    "Put your donation here",
  ] {
    #expect(TextRules.dummyText(good).isEmpty, "\(good)")
  }
}

@Test func spelledOut() {
  #expect(TextRules.spelledOut("site.app slash donate") == ["site.app slash donate"])
  #expect(TextRules.spelledOut("mysite dot com").count == 1)
  #expect(TextRules.spelledOut("Slash your costs, connect the dots").isEmpty)
}

@Test func links() {
  #expect(TextRules.links("Visit my-site.vercel.app/donate.") == ["my-site.vercel.app/donate"])
  #expect(TextRules.links("https://a.travel/x?y=1") == ["https://a.travel/x?y=1"])
  #expect(TextRules.links("Edit CLAUDE.md, mail me@site.com, stay home.In winter").isEmpty)
}

@Test func creditLine() {
  #expect(Set(["Asha", "Ravi", "Meera"]).isSubset(of: TextRules.names("By Asha, Ravi and Meera")))
}
