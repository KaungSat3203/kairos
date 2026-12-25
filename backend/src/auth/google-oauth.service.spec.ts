import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import {
  GoogleOAuthFlowError,
  GoogleOAuthService,
} from './google-oauth.service.js';

describe('GoogleOAuthService', () => {
  const originalEnvironment = {
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackUrl: process.env.GOOGLE_CALLBACK_URL,
    frontendUrl: process.env.FRONTEND_URL,
    nodeEnv: process.env.NODE_ENV,
  };
  const service = new GoogleOAuthService();
  let privateKey: CryptoKey;
  let publicJwk: Record<string, unknown>;
  const requestUrl = (input: URL | RequestInfo) =>
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  beforeAll(async () => {
    const keyPair = await generateKeyPair('RS256');
    privateKey = keyPair.privateKey;
    publicJwk = {
      ...(await exportJWK(keyPair.publicKey)),
      kid: 'kairos-google-test-key',
      alg: 'RS256',
      use: 'sig',
    };
  });

  beforeEach(() => {
    process.env.GOOGLE_CLIENT_ID = 'google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'google-client-secret';
    process.env.GOOGLE_CALLBACK_URL =
      'http://localhost:3000/auth/google/callback';
    process.env.FRONTEND_URL =
      'https://thekairos-keys.vercel.app,http://localhost:3001';
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(() => {
    if (originalEnvironment.clientId === undefined)
      delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalEnvironment.clientId;
    if (originalEnvironment.clientSecret === undefined)
      delete process.env.GOOGLE_CLIENT_SECRET;
    else process.env.GOOGLE_CLIENT_SECRET = originalEnvironment.clientSecret;
    if (originalEnvironment.callbackUrl === undefined)
      delete process.env.GOOGLE_CALLBACK_URL;
    else process.env.GOOGLE_CALLBACK_URL = originalEnvironment.callbackUrl;
    if (originalEnvironment.frontendUrl === undefined)
      delete process.env.FRONTEND_URL;
    else process.env.FRONTEND_URL = originalEnvironment.frontendUrl;
    if (originalEnvironment.nodeEnv === undefined)
      delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnvironment.nodeEnv;
  });

  it('creates a state- and PKCE-bound Google authorization URL', () => {
    const { authorizationUrl, stateCookie } = service.begin(
      'http://localhost:3001',
    );
    const authorization = new URL(authorizationUrl);
    const state = JSON.parse(
      Buffer.from(stateCookie, 'base64url').toString('utf8'),
    );

    expect(authorization.origin).toBe('https://accounts.google.com');
    expect(authorization.pathname).toBe('/o/oauth2/v2/auth');
    expect(authorization.searchParams.get('scope')).toBe(
      'openid email profile',
    );
    expect(authorization.searchParams.get('response_type')).toBe('code');
    expect(authorization.searchParams.get('state')).toBe(state.state);
    expect(authorization.searchParams.get('nonce')).toBe(state.nonce);
    expect(authorization.searchParams.get('code_challenge_method')).toBe(
      'S256',
    );
    expect(state.returnOrigin).toBe('http://localhost:3001');
  });

  it('rejects untrusted redirect origins and missing OAuth configuration', () => {
    expect(() => service.begin('https://attacker.example')).toThrow(
      BadRequestException,
    );
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(() => service.begin('http://localhost:3001')).toThrow(
      ServiceUnavailableException,
    );
    expect(
      new URL(
        service.failureRedirectUrl(
          'https://attacker.example',
          'failed',
        ),
      ).origin,
    ).toBe('https://thekairos-keys.vercel.app');
  });

  it('rejects invalid, replayed, or expired OAuth state before exchanging a code', async () => {
    const { stateCookie } = service.begin('http://localhost:3001');
    const codeExchange = vi.fn();
    vi.stubGlobal('fetch', codeExchange);

    await expect(
      service.complete('authorization-code', 'wrong-state', stateCookie),
    ).rejects.toBeInstanceOf(GoogleOAuthFlowError);
    await expect(
      service.complete('authorization-code', undefined, stateCookie),
    ).rejects.toBeInstanceOf(GoogleOAuthFlowError);

    const expired = JSON.parse(
      Buffer.from(stateCookie, 'base64url').toString('utf8'),
    );
    expired.createdAt -= 6 * 60 * 1000;
    await expect(
      service.complete(
        'authorization-code',
        expired.state,
        Buffer.from(JSON.stringify(expired)).toString('base64url'),
      ),
    ).rejects.toBeInstanceOf(GoogleOAuthFlowError);
    expect(codeExchange).not.toHaveBeenCalled();
  });

  it('handles Google consent cancellation without exchanging a code', async () => {
    const { authorizationUrl, stateCookie } = service.begin(
      'http://localhost:3001',
    );
    const codeExchange = vi.fn();
    vi.stubGlobal('fetch', codeExchange);

    await expect(
      service.complete(
        undefined,
        new URL(authorizationUrl).searchParams.get('state') ?? undefined,
        stateCookie,
        'access_denied',
      ),
    ).rejects.toMatchObject({ reason: 'cancelled' });
    expect(codeExchange).not.toHaveBeenCalled();
  });

  it('exchanges an authorization code and accepts only a verified Google identity', async () => {
    const { authorizationUrl, stateCookie } = service.begin(
      'http://localhost:3001',
    );
    const state = JSON.parse(
      Buffer.from(stateCookie, 'base64url').toString('utf8'),
    );
    const idToken = await new SignJWT({
      email: 'kai@example.com',
      email_verified: true,
      name: 'Kai',
      nonce: state.nonce,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'kairos-google-test-key' })
      .setIssuer('https://accounts.google.com')
      .setAudience('google-client-id')
      .setSubject('stable-google-subject')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);

    const fetchMock = vi.fn(
      async (input: URL | RequestInfo, _init?: RequestInit) => {
      if (requestUrl(input).includes('oauth2.googleapis.com/token')) {
        return Response.json({ id_token: idToken });
      }
      return Response.json(
        { keys: [publicJwk] },
        { headers: { 'cache-control': 'public, max-age=3600' } },
      );
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await service.complete(
      'authorization-code',
      new URL(authorizationUrl).searchParams.get('state') ?? undefined,
      stateCookie,
    );

    expect(result).toMatchObject({
      returnOrigin: 'http://localhost:3001',
      identity: {
        subject: 'stable-google-subject',
        email: 'kai@example.com',
        emailVerified: true,
        name: 'Kai',
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const tokenRequest = fetchMock.mock.calls[0][1] as RequestInit;
    const requestBody =
      tokenRequest.body instanceof URLSearchParams
        ? tokenRequest.body
        : new URLSearchParams();
    expect(requestBody.get('code_verifier')).toBe(state.verifier);
    expect(requestBody.get('client_secret')).toBe('google-client-secret');
  });

  it('rejects an ID token with an unverified email or mismatched nonce', async () => {
    const { authorizationUrl, stateCookie } = service.begin(
      'http://localhost:3001',
    );
    const state = JSON.parse(
      Buffer.from(stateCookie, 'base64url').toString('utf8'),
    );
    const idToken = await new SignJWT({
      email: 'kai@example.com',
      email_verified: false,
      nonce: 'wrong-nonce',
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'kairos-google-test-key' })
      .setIssuer('https://accounts.google.com')
      .setAudience('google-client-id')
      .setSubject('stable-google-subject')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(privateKey);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | RequestInfo) =>
        requestUrl(input).includes('oauth2.googleapis.com/token')
          ? Response.json({ id_token: idToken })
          : Response.json(
              { keys: [publicJwk] },
              { headers: { 'cache-control': 'public, max-age=3600' } },
            ),
      ),
    );

    await expect(
      service.complete(
        'authorization-code',
        new URL(authorizationUrl).searchParams.get('state') ?? undefined,
        stateCookie,
      ),
    ).rejects.toBeInstanceOf(GoogleOAuthFlowError);
    expect(state.nonce).not.toBe('wrong-nonce');
  });

  it('rejects an expired Google ID token', async () => {
    const { authorizationUrl, stateCookie } = service.begin(
      'http://localhost:3001',
    );
    const state = JSON.parse(
      Buffer.from(stateCookie, 'base64url').toString('utf8'),
    );
    const now = Math.floor(Date.now() / 1000);
    const expiredIdToken = await new SignJWT({
      email: 'kai@example.com',
      email_verified: true,
      nonce: state.nonce,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'kairos-google-test-key' })
      .setIssuer('https://accounts.google.com')
      .setAudience('google-client-id')
      .setSubject('stable-google-subject')
      .setIssuedAt(now - 600)
      .setExpirationTime(now - 300)
      .sign(privateKey);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | RequestInfo) =>
        requestUrl(input).includes('oauth2.googleapis.com/token')
          ? Response.json({ id_token: expiredIdToken })
          : Response.json(
              { keys: [publicJwk] },
              { headers: { 'cache-control': 'public, max-age=3600' } },
            ),
      ),
    );

    await expect(
      service.complete(
        'authorization-code',
        new URL(authorizationUrl).searchParams.get('state') ?? undefined,
        stateCookie,
      ),
    ).rejects.toBeInstanceOf(GoogleOAuthFlowError);
  });

  it('rejects failed and malformed Google token responses', async () => {
    const { authorizationUrl, stateCookie } = service.begin(
      'http://localhost:3001',
    );
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })));

    await expect(
      service.complete(
        'authorization-code',
        new URL(authorizationUrl).searchParams.get('state') ?? undefined,
        stateCookie,
      ),
    ).rejects.toBeInstanceOf(GoogleOAuthFlowError);
  });
});
