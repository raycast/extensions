/**
 * Checks whether the provided string is a valid URL
 *
 * @param string - The string to validate as a URL
 * @returns Whether the string is a valid URL
 */
const isValidUrl = (string: string): boolean => {
  try {
    new URL(string);
    return true;
  } catch {
    return false;
  }
};

export { isValidUrl };
