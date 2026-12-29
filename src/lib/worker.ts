let policy: TrustedTypePolicy | undefined;

/**
 * The published page only runs code from addresses that a policy has checked, see
 * `CONTENT_SECURITY_POLICY` in `vite.config.ts`. A plain `new Worker(address)` works in development
 * and fails there. This policy lets nothing pass that does not come from the page itself.
 */
function trust(address: string): string {
  const { origin } = window.location;
  if (new URL(address, window.location.href).origin !== origin) {
    throw new TypeError(`Not a script of this page: ${address}`);
  }
  policy ??= window.trustedTypes?.createPolicy("own-workers", {
    createScriptURL: (checked) => checked,
  });
  return policy ? policy.createScriptURL(address) : address;
}

/**
 * Starts a worker from an address that comes from an import with `?worker&url`. Returns `null` if
 * the browser refuses at once. If the script cannot be loaded, the worker reports an `error` later.
 */
export function startWorker(address: string, name: string): Worker | null {
  try {
    return new Worker(trust(address), { type: "module", name });
  } catch {
    return null;
  }
}
