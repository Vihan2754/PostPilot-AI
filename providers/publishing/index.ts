import { MockPublishingProvider } from "./mock-publishing.provider";
import type { PublishingProvider } from "./publishing-provider.interface";

/** Single switch point. A future MetaPublishingProvider implements the same interface and is selected here. */
export function getPublishingProvider(): PublishingProvider { return new MockPublishingProvider(); }
