type BankMetadata = { file: string; bytes: number; sha256: string };
type BankEnvironment = { request: typeof fetch; storage: () => CacheStorage | undefined; crypto: () => Crypto | undefined };
const defaults: BankEnvironment = {
  request: (...args) => fetch(...args),
  storage: () => { try { return globalThis.caches; } catch { return undefined; } },
  crypto: () => globalThis.crypto,
};

/** Persistent, content-versioned instrument bytes; storage remains optional. */
export class AudioBank {
  private pending: Promise<ArrayBuffer> | null = null;
  private readonly prefix: string;
  private readonly cacheName: string;
  constructor(private readonly url: string, private readonly metadata: BankMetadata,
    private readonly environment: BankEnvironment = defaults) {
    // Scope cleanup to this game's base path, including on shared hosting origins.
    this.prefix = `xmas-slay:audio:${url.slice(0, url.lastIndexOf('/') + 1)}:`;
    this.cacheName = this.prefix + metadata.sha256;
  }

  load(): Promise<ArrayBuffer> {
    if (!this.pending) this.pending = this.read().catch(error => { this.pending = null; throw error; });
    return this.pending;
  }

  private async valid(bytes: ArrayBuffer): Promise<boolean> {
    if (bytes.byteLength !== this.metadata.bytes) return false;
    const subtle = this.environment.crypto()?.subtle;
    if (!subtle) return false;
    const digest = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('') === this.metadata.sha256;
  }

  private async read(): Promise<ArrayBuffer> {
    let cache: Cache | undefined;
    let storage: CacheStorage | undefined;
    try {
      storage = this.environment.storage();
      cache = await storage?.open(this.cacheName);
      const saved = await cache?.match(this.url);
      if (saved) {
        const bytes = await saved.arrayBuffer();
        if (await this.valid(bytes)) return bytes;
        await cache!.delete(this.url);
      }
    } catch { /* Private mode, blocked storage or damaged entries use the network. */ }
    const response = await this.environment.request(this.url, { cache: "reload" });
    if (!response.ok) throw new Error('The instrument bank could not be loaded. Please retry.');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== this.metadata.bytes) throw new Error('The instrument bank download is incomplete. Please retry.');
    // A failed write or missing Web Crypto must never prevent normal audio loading.
    // Only verified bytes are persisted, even if HTTP caches or the network are stale.
    if (this.environment.crypto()?.subtle) {
      if (!await this.valid(bytes)) throw new Error('The instrument bank is damaged or out of date. Please reload and retry.');
      try {
        if (cache && storage) {
          await cache.put(this.url, new Response(bytes));
          for (const name of await storage.keys()) {
            if (name.startsWith(this.prefix) && name !== this.cacheName) await storage.delete(name);
          }
        }
      } catch { /* Quota errors do not invalidate the verified in-memory bank. */ }
    }
    return bytes;
  }
}
