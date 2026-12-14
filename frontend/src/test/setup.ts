import "@testing-library/jest-dom/vitest";

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

function installMemoryStorageIfMissing(
  property: "localStorage" | "sessionStorage",
): void {
  if (
    typeof window !== "undefined" &&
    typeof window[property]?.getItem !== "function"
  ) {
    const storage = new MemoryStorage();
    Object.defineProperty(window, property, {
      value: storage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, property, {
      value: storage,
      configurable: true,
      writable: true,
    });
  }
}

installMemoryStorageIfMissing("localStorage");
installMemoryStorageIfMissing("sessionStorage");

if (
  typeof HTMLDialogElement !== "undefined" &&
  typeof HTMLDialogElement.prototype.showModal !== "function"
) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(returnValue?: string) {
    if (returnValue !== undefined) {
      this.returnValue = returnValue;
    }
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}
