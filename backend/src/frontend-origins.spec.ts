import { getFrontendOrigins, isAllowedFrontendOrigin } from './frontend-origins.js';

describe('frontend origin configuration', () => {
  const originalFrontendUrl = process.env.FRONTEND_URL;

  afterEach(() => {
    if (originalFrontendUrl === undefined) delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalFrontendUrl;
  });

  it('allows production and local origins by default', () => {
    delete process.env.FRONTEND_URL;

    expect(getFrontendOrigins()).toEqual([
      'https://thekairos-keys.vercel.app',
      'http://localhost:3001',
    ]);
  });

  it('supports a comma-separated production and local origin allowlist', () => {
    process.env.FRONTEND_URL =
      'https://thekairos-keys.vercel.app/, http://localhost:3001/path';

    expect(isAllowedFrontendOrigin('https://thekairos-keys.vercel.app')).toBe(
      true,
    );
    expect(isAllowedFrontendOrigin('http://localhost:3001')).toBe(true);
    expect(isAllowedFrontendOrigin('https://untrusted.example')).toBe(false);
  });

  it('rejects malformed configured origins rather than widening access', () => {
    expect(() => getFrontendOrigins('not a url')).toThrow();
  });
});
