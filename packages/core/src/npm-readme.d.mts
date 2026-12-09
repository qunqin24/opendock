export declare function tarballFiles(
  input: Uint8Array,
  keep: (name: string, size: number) => boolean,
  options?: { maxUnpacked?: number },
): Map<string, Buffer>;
export declare function readmeFromTarball(input: Uint8Array, options?: { maxUnpacked?: number }): string | null;
export declare function readmeFromFiles(files: Map<string, Uint8Array>): string | null;
export declare function fetchNpmTarball(url: string, options?: { timeoutMs?: number; maxBytes?: number }): Promise<Buffer | null>;
export declare function fetchNpmReadme(url: string, options?: { timeoutMs?: number; maxBytes?: number }): Promise<string | null>;
