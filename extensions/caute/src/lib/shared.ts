/** Work that is only ever done once at a time: whoever asks while it is going on is given that one's answer. */
export function shared<A extends unknown[], T>(work: (...args: A) => Promise<T>): (...args: A) => Promise<T> {
  let going: Promise<T> | null = null;
  return (...args) => {
    going ??= work(...args).finally(() => {
      going = null;
    });
    return going;
  };
}
