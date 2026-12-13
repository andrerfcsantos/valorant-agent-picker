/**
 * The PostHog SDK and the extensions the site uses, in one module so that
 * `analytics.ts` can load them with a single `import()`: one chunk, fetched
 * after the page has loaded. Imported separately, the two would each carry
 * their own copy of the SDK's core.
 */
export { default as posthog } from "posthog-js/dist/module.slim";
export {
  AnalyticsExtensions,
  ErrorTrackingExtensions,
  SessionReplayExtensions,
} from "posthog-js/dist/extension-bundles";
