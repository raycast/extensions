import { count } from "./count";

describe("count", () => {
  test("returns zero for every metric on empty input", () => {
    expect(count("", true)).toEqual({
      characters: 0,
      letters: 0,
      words: 0,
      sentences: 0,
      paragraphs: 0,
      reading_time: 0,
      speaking_time: 0,
    });
  });

  test("only counts whitespace as characters when requested", () => {
    const text = "   \n\t   ";
    expect(count(text, true)).toMatchObject({ characters: 8, letters: 0, words: 0, sentences: 0, paragraphs: 0 });
    expect(count(text, false)).toEqual(count("", false));
  });

  test.each([
    ["This is a simple English sentence.", 6],
    ["Hello, world! How are you today?", 6],
    ["Hello,world!", 2],
    ["It's a well-known fact.", 5],
    ["你好世界", 2],
    ["你好，世界！", 2],
    ["こんにちは世界", 2],
    ["안녕하세요", 1],
    ["ฉันรักภาษาไทย", 4],
    ["Hello 你好 world 世界", 4],
    ["pre你好post", 3],
    ["“你好”……世界！", 2],
    ["👋 🌍 • ⸻", 0],
  ])("counts words in %j", (text, words) => {
    expect(count(text, true).words).toBe(words);
  });

  test("distinguishes Chinese characters, letters, and words", () => {
    expect(count("你好，世界！", true)).toMatchObject({ characters: 6, letters: 4, words: 2, sentences: 1 });
  });

  test.each([
    ["你好世界", 4],
    ["你好，Raycast 2026！", 9],
    ["こんにちは世界", 7],
    ["안녕하세요", 5],
    ["𠮷野家", 3],
    ["123 ４５６ ١٢٣ • … 👋", 0],
  ])("counts letters in %j independently of whitespace", (text, letters) => {
    expect(count(text, true).letters).toBe(letters);
    expect(count(text, false).letters).toBe(letters);
  });

  test("counts combining marks and emoji sequences as part of their graphemes", () => {
    const text = "e\u0301 👨‍👩‍👧‍👦 🇨🇳 👍🏽";
    expect(count(text, true)).toMatchObject({ characters: 7, letters: 1, words: 1 });
    expect(count(text, false)).toMatchObject({ characters: 4, letters: 1, words: 1 });
  });

  test("toggling whitespace only changes the character count", () => {
    const text = " Hello\tworld!\n";
    const result = count(text, true);
    expect(result.characters).toBe(14);
    expect(count(text, false)).toEqual({ ...result, characters: 11 });
  });

  test.each([
    ["他說“你好”。", 2],
    ["他說‘你好’。", 2],
    ["內在——外在……", 2],
    ["內在⋯⋯外在", 2],
    ["丹尼爾·康納曼", 4],
    ["丹尼爾・康納曼", 4],
    ["自我(敘事)概念", 3],
    ["科技/社會", 2],
    ["二〇二六年", 4],
    ["人々", 1],
    ["\u200b你好\u200b", 1],
    ["R & D (state-of-the-art) — it’s “C#”", 8],
  ])("does not count punctuation as words in %s", (text, words) => {
    expect(count(text, true).words).toBe(words);
  });

  test("counts supplementary Han characters separately from adjacent Latin words", () => {
    expect(count("A𠀀𠀁B", true)).toMatchObject({ words: 4, characters: 4 });
  });

  test.each([
    ["你好。今天好嗎？好！", 3],
    ["「真的嗎？！」他說：「真的。」", 2],
    ["（本当？）", 1],
    ["【本当？】", 1],
    ["《本当？》", 1],
    ["〔本当？〕", 1],
    ["〈本当？〉", 1],
    ["［本当？］", 1],
    ["[你好。]", 1],
    ["{你好。}", 1],
    ["This is sentence one. This is sentence two! Is this sentence three? Yes, it is.", 4],
    ["你好！今天天气怎么样？很好。", 3],
    ["It's 3.14. Next?", 2],
    ["Hello, 世界！\n\nこんにちは世界。\n\n안녕하세요.", 3],
    ["First.\nSecond.", 2],
    ["Buy milk\nCall Sam", 2],
    ["Done!!!", 1],
    ["Version 3.14 is here. Next", 2],
    ["標題\n\nDec 24, 2026\r\n第一句。第二句。", 4],
    ["我想……算了。", 1],
    ["「我……」他說。", 1],
    ["Wait… What?", 2],
    ["He whispered, “Wait…” Then he left.", 2],
    ["真的嗎？……\n---\n好。", 2],
    ["1. 你好\n12. 世界。再見", 3],
    ["It was 42. Next", 2],
  ])("counts sentences in %s", (text, sentences) => {
    expect(count(text, true).sentences).toBe(sentences);
  });

  test("counts paragraphs separated by blank lines with Windows line endings", () => {
    expect(count("First\r\n \r\nSecond\r\n", true).paragraphs).toBe(2);
  });

  test("counts graphemes with and without whitespace", () => {
    const text = " 𠀀\t🙂\nA　";
    expect(count(text, true).characters).toBe(7);
    expect(count(text, false).characters).toBe(3);
  });

  test("keeps paragraph breaks and skips blank lines when counting sentences", () => {
    const text = "First line.\n\nSecond  line with  extra spaces.";
    expect(count(text, true)).toMatchObject({ words: 7, paragraphs: 2, sentences: 2 });
  });

  test.each([
    ["字".repeat(390), 1, 2],
    ["字".repeat(391), 2, 2],
    ["字".repeat(255), 1, 1],
    ["字".repeat(195) + " word".repeat(138), 2, 2], // 0.5 + 0.502 minutes to read
  ])("uses Chinese speeds for Chinese characters", (text, reading, speaking) => {
    expect(count(text, true)).toMatchObject({ reading_time: reading, speaking_time: speaking });
  });

  test("combines CJK characters and other words for time estimates", () => {
    const text = "Hello 你好 world 世界。".repeat(100);
    expect(count(text, true)).toMatchObject({ words: 400, sentences: 100, reading_time: 2, speaking_time: 3 });
  });
});
