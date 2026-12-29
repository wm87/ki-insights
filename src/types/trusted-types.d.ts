/** The part of the Trusted Types API that the app needs. TypeScript does not know it yet. */

/** An address that a policy has checked. The browser takes it wherever it expects an address. */
type TrustedScriptURL = string & { readonly __trusted: "script-url" };

interface TrustedTypePolicy {
  readonly createScriptURL: (address: string) => TrustedScriptURL;
}

interface TrustedTypePolicyFactory {
  readonly createPolicy: (
    name: string,
    rules: { readonly createScriptURL: (address: string) => string },
  ) => TrustedTypePolicy;
}

interface Window {
  /** Missing in older browsers, which then do not demand it either. */
  readonly trustedTypes?: TrustedTypePolicyFactory;
}
