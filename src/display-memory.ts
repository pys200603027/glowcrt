namespace RetroCrt {
  export const memoryKey = (path: string, full: boolean) => tunePrefix + (full ? "full:" : "window:") + path;
  export class DisplayMemory {
    private readonly values = new Map<string, unknown>();
    private readonly writes = new Map<string, object>();
    private readonly errors = new Set<string>();
    constructor(private readonly preferences: Pick<Preferences, "saveTuning">) {}
    get busy() {
      return this.writes.size > 0 || this.errors.size > 0;
    }
    writing(key: string) {
      return this.writes.has(key);
    }
    failed(key: string) {
      return this.errors.has(key);
    }
    get(key: string) {
      return this.values.get(key);
    }
    receive(key: string, value: unknown, initial = false) {
      if (key.startsWith(tunePrefix) && !(initial ? this.values.has(key) : this.writes.has(key)))
        this.values.set(key, value);
    }
    async save(key: string, values: ReadonlyMap<string, number>, settled: () => void) {
      const data = Object.fromEntries(values);
      this.values.set(key, data);
      this.writes.set(key, data);
      this.errors.delete(key);
      let failed = false;
      try {
        await this.preferences.saveTuning(key, data);
      } catch {
        failed = true;
      }
      // A late acknowledgement must not release a subsequent write or clear its error.
      if (this.writes.get(key) !== data) return;
      this.writes.delete(key);
      if (failed) this.errors.add(key);
      settled();
    }
  }
}
