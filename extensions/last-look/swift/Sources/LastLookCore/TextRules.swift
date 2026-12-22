import Foundation
import NaturalLanguage

/// Fixed rules over the text read from a page. No AI, same answer every time.
public enum TextRules {
  static func matches(_ pattern: String, _ text: String) -> [String] {
    // Patterns are constants in this file, so a bad one is a programmer error.
    let regex = try! NSRegularExpression(pattern: pattern, options: .caseInsensitive)
    return regex.matches(in: text, range: NSRange(text.startIndex..., in: text)).compactMap {
      Range($0.range, in: text).map { String(text[$0]).trimmingCharacters(in: .whitespaces) }
    }
  }

  static func isDate(_ s: String) -> Bool {
    !matches(#"^(\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{2,4})$"#, s).isEmpty
  }

  public static func phones(_ line: String) -> [String] {
    matches(#"(?<![\w.,/])\+?\(?\d[\d \-().]{6,}\d(?![\w/])"#, line).filter {
      let n = $0.filter(\.isNumber).count
      return (8...15).contains(n) && !isDate($0) && matches(#"^\d{4} ?- ?\d{4}$"#, $0).isEmpty
    }
  }

  public static func isDummyPhone(_ phone: String) -> Bool {
    let d = phone.filter(\.isNumber)
    return ["1234567", "9876543210", "00000"].contains { d.contains($0) } || !matches(#"(\d)\1{5}"#, d).isEmpty
  }

  public static func dummyText(_ line: String) -> [String] {
    matches(
      #"lorem ipsum|\bTBD\b|\b(your|insert) (\w+ )?(name|logo|text|title|company|address|email|phone|number|photo|image|date|link|url|website|tagline)s? here\b|\bx{4,}\b|(?<![\d,.])0{5,}(?![\d,.])|\bexample\.(com|org)\b"#,
      line) + phones(line).filter(isDummyPhone)
  }

  public static func spelledOut(_ line: String) -> [String] {
    matches(#"\S+ slash \S+|\S+ dot (com|in|org|net|app|io|co|ai|dev)\b"#, line)
  }

  public static func emails(_ line: String) -> [String] {
    matches(#"[\w.+-]+@[\w-]+(\.[\w-]+)+"#, line)
  }

  public static func links(_ line: String) -> [String] {
    // Bare domains need a common ending, so file names such as notes.md are not treated as websites.
    let common = "com|org|net|in|app|io|ai|dev|co|me|edu|gov|info|xyz|page|link|site|store|shop|tech|uk|us|ly|gle|bio"
    return matches(
      #"(?<![\w@.-])((https?://|www\.)([a-z0-9-]+\.)+[a-z]{2,}|([a-z0-9-]+\.)+(\#(common)))(?![\w@-])(:\d+)?([/?#][^\s]*)?"#,
      line
    )
    .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: ".,;:!?)]}\"'")) }
    // "at home.In winter" is a missing space, not a web address.
    .filter {
      matches(#"^[^/]*\.[A-Z][a-z]+$"#, $0).isEmpty
        || $0.range(of: #"\.[A-Z][a-z]+$"#, options: .regularExpression) == nil
    }
  }

  public static func dates(_ line: String) -> [String] {
    guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.date.rawValue) else { return [] }
    let phoneNumbers = phones(line)
    return detector.matches(in: line, range: NSRange(line.startIndex..., in: line)).compactMap {
      Range($0.range, in: line).map { String(line[$0]) }
    }
    .filter { date in date.contains(where: \.isNumber) && !phoneNumbers.contains { $0.contains(date) } }
  }

  public static func names(_ text: String) -> [String] {
    let tagger = NLTagger(tagSchemes: [.nameType])
    tagger.string = text
    var found: [String] = []
    tagger.enumerateTags(
      in: text.startIndex..<text.endIndex, unit: .word, scheme: .nameType,
      options: [.omitPunctuation, .omitWhitespace, .joinNames]
    ) { tag, range in
      let name = String(text[range])
      // It also takes the start of ordinary sentences for names, so every word needs a capital.
      if tag == .personalName, name.split(separator: " ").allSatisfy({ $0.first?.isUppercase == true }) {
        found.append(name)
      }
      return true
    }
    // Apple's name finder misses many names in credit lines such as "By Asha, Ravi and Meera".
    for line in text.split(separator: "\n")
    where line.range(of: #"^(By|With) [A-Z]"#, options: .regularExpression) != nil {
      let people = line.drop { $0 != " " }.replacingOccurrences(of: " and ", with: ",").replacingOccurrences(
        of: "&", with: ",")
      found += people.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
        .filter { $0.range(of: #"^[A-Z][\w.'-]*( [A-Z][\w.'-]*){0,3}$"#, options: .regularExpression) != nil }
    }
    return found
  }
}
