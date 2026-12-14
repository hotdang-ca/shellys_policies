export const ADMIN_PASSCODE_STORAGE_KEY = "shellys-policies:admin-passcode:v1";

function getSessionStorage(): Storage | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const storage = window.sessionStorage;
    if (
      storage &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function" &&
      typeof storage.removeItem === "function"
    ) {
      return storage;
    }
  } catch {
    return null;
  }
  return null;
}

export function loadAdminPasscode(): string | null {
  const storage = getSessionStorage();
  if (!storage) {
    return null;
  }
  try {
    const value = storage.getItem(ADMIN_PASSCODE_STORAGE_KEY);
    return value && value.length > 0 ? value : null;
  } catch {
    return null;
  }
}

export function saveAdminPasscode(passcode: string): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }
  try {
    if (!passcode) {
      storage.removeItem(ADMIN_PASSCODE_STORAGE_KEY);
      return;
    }
    storage.setItem(ADMIN_PASSCODE_STORAGE_KEY, passcode);
  } catch {
    // Ignore storage quota or private browsing errors gracefully.
  }
}

export function clearAdminPasscode(): void {
  const storage = getSessionStorage();
  if (!storage) {
    return;
  }
  try {
    storage.removeItem(ADMIN_PASSCODE_STORAGE_KEY);
  } catch {
    // Ignore storage errors gracefully.
  }
}
