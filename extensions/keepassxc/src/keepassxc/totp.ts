import { URI } from "otpauth";

/**
 * Generates a TOTP code given the TOTP URL
 *
 * @param totpUrl - The TOTP URL
 * @returns The generated TOTP code
 */
const getTotpCode = (totpUrl: string): string => {
  const totp = URI.parse(totpUrl);
  const code = totp.generate();
  return code;
};

export { getTotpCode };
