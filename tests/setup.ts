import { afterEach } from 'vitest';

// jest-dom matchers only make sense in a DOM environment; import lazily so the
// node-based engine/server suites stay light.
if (typeof document !== 'undefined') {
  await import('@testing-library/jest-dom/vitest');
  const { cleanup } = await import('@testing-library/react');
  afterEach(() => cleanup());
}
