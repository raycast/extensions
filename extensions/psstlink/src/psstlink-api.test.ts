import { buildShareUrl, createSecretLink } from "./psstlink-api";

describe("buildShareUrl", () => {
  it("builds a url with fragment key", () => {
    expect(buildShareUrl("https://psstlink.com", "abc123", "keyPart")).toBe("https://psstlink.com/s/abc123#keyPart");
  });
});

describe("createSecretLink", () => {
  it("rejects an empty secret without trimming whitespace", async () => {
    await expect(createSecretLink({ secret: "" }, "https://psstlink.com")).rejects.toThrow("Secret cannot be empty.");
  });

  it("accepts whitespace-only secrets", async () => {
    const fetchMock = jest.spyOn(global, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ id: "slip-id", expiresAt: 1 }),
    } as Response);

    await expect(createSecretLink({ secret: "   " }, "https://psstlink.com")).resolves.toMatchObject({
      link: expect.stringContaining("/s/slip-id#"),
    });

    const requestBody = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string) as {
      ciphertext: string;
    };
    expect(requestBody.ciphertext).toBeTruthy();

    fetchMock.mockRestore();
  });
});
