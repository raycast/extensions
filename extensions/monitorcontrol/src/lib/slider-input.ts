// Raycast provides shortcut callbacks without a key-up event. Never buffer input.
export class SliderInput {
  private active?: Promise<void>;
  private reloading = false;

  async press(direction: -1 | 1, apply: (direction: -1 | 1) => Promise<void>): Promise<void> {
    if (this.active || this.reloading) return;
    this.active = apply(direction);
    try {
      await this.active;
    } finally {
      this.active = undefined;
    }
  }

  async reload(read: () => Promise<unknown>): Promise<void> {
    if (this.reloading) return;
    this.reloading = true;
    try {
      await this.active;
      await read();
    } finally {
      this.reloading = false;
    }
  }
}
