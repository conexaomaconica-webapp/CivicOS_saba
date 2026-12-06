// Polyfill seguro de Web Storage para Node.js 22 + Vitest 2.1.9 (quando --localstorage-file não é informado)
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

if (typeof window !== 'undefined') {
  try {
    if (!window.localStorage || typeof window.localStorage.clear !== 'function') {
      const mem = createMemoryStorage();
      Object.defineProperty(window, 'localStorage', { value: mem, configurable: true });
      Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true });
    }
  } catch {
    const mem = createMemoryStorage();
    Object.defineProperty(window, 'localStorage', { value: mem, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: mem, configurable: true });
  }
}

