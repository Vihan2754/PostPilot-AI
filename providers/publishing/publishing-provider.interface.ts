export type PublishRequest = {
  idempotencyKey: string; // real providers should pass this to the platform API so retries cannot double-post
  platform: "FACEBOOK" | "INSTAGRAM";
  caption: string; hashtags: string[]; cta: string;
  attempt: number; // 1-based
};
export type PublishResult =
  | { ok: true; response: Record<string, unknown> }
  | { ok: false; error: string; retryable: boolean; response?: Record<string, unknown> };

export interface PublishingProvider {
  readonly name: string;
  readonly isSimulated: boolean;
  publish(req: PublishRequest): Promise<PublishResult>;
}
