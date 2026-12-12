export class LimitedMap<K, V> extends Map<K, V> {
  private limit: number;

  constructor(limit: number) {
    super();
    this.limit = limit;
  }

  set(key: K, value: V): this {
    // Re-inserting moves the key to the end, so the oldest entry is the one evicted.
    if (this.has(key)) {
      this.delete(key);
    } else if (this.size >= this.limit) {
      this.delete(this.keys().next().value as K);
    }
    super.set(key, value);
    return this;
  }
}
