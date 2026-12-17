/**
 * Product switches. Emergency rides are out of the MVP: the backend does not mount /rides unless
 * RIDES_ENABLED is set, so the app hides every entry point and never starts the ride tracker.
 * The code stays in the tree, dormant; turn both switches on together to bring rides back.
 */
export const FEATURES = {
  rides: false,
} as const;
