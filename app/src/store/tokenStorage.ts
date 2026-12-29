// Metro selects tokenStorage.native.ts on iOS/Android. Web and tests keep
// tokens in this tab's memory only, never in localStorage or browser cookies.
let value: string | null = null;

export const tokenStorage = {
  async read(): Promise<string | null> {
    return value;
  },
  async write(next: string): Promise<void> {
    value = next;
  },
  async clear(): Promise<void> {
    value = null;
  },
};
