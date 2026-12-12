import type { PublishRequest, PublishResult, PublishingProvider } from "./publishing-provider.interface";

/**
 * SIMULATED publishing. Nothing is sent to Facebook or Instagram and no real post URL is ever produced.
 * Failure simulation is driven by markers in the caption so it can be demonstrated on purpose:
 *   [simulate-fail]    always fails (retryable, ends FAILED after all attempts)
 *   [simulate-flaky]   fails on attempt 1, succeeds afterwards (shows retry + backoff)
 *   [simulate-reject]  fails with a non-retryable error (no retries)
 */
export class MockPublishingProvider implements PublishingProvider {
  readonly name = "mock";
  readonly isSimulated = true;

  async publish(req: PublishRequest): Promise<PublishResult> {
    const text = req.caption.toLowerCase();
    const base = { provider: this.name, simulated: true, platform: req.platform, attempt: req.attempt };
    if (text.includes("[simulate-reject]")) return { ok: false, retryable: false, error: "Simulated: the platform rejected this content", response: { ...base, code: "SIMULATED_REJECTED" } };
    if (text.includes("[simulate-fail]")) return { ok: false, retryable: true, error: "Simulated: platform temporarily unavailable", response: { ...base, code: "SIMULATED_UNAVAILABLE" } };
    if (text.includes("[simulate-flaky]") && req.attempt < 2) return { ok: false, retryable: true, error: "Simulated: temporary network error", response: { ...base, code: "SIMULATED_NETWORK" } };
    return {
      ok: true,
      response: { ...base, code: "SIMULATED_OK", providerPostId: `mock_${req.idempotencyKey}`, message: `Simulated publish. Nothing was posted to ${req.platform === "FACEBOOK" ? "Facebook" : "Instagram"}.` },
    };
  }
}
