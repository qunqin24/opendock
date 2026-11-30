export declare function readmeFromTarball(input: Uint8Array, options?: { maxUnpacked?: number }): string | null;
export declare function fetchNpmReadme(url: string, options?: { timeoutMs?: number; maxBytes?: number }): Promise<string | null>;
