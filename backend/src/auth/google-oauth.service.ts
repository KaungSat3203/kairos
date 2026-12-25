import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { getFrontendOrigins, isAllowedFrontendOrigin } from '../frontend-origins.js';

const GOOGLE_AUTHORIZATION_ENDPOINT =
  'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/oauth2/v3/certs'),
);
const STATE_COOKIE_MAX_AGE_MS = 5 * 60 * 1000;

export type GoogleOAuthFailureReason =
  | 'cancelled'
  | 'failed'
  | 'unavailable'
  | 'account';

export class GoogleOAuthFlowError extends Error {
  constructor(
    readonly reason: GoogleOAuthFailureReason,
    readonly returnOrigin?: string,
  ) {
    super('Google sign-in could not be completed');
  }
}

type OAuthState = {
  state: string;
  nonce: string;
  verifier: string;
  returnOrigin: string;
  createdAt: number;
};

@Injectable()
export class GoogleOAuthService {
  begin(returnTo?: string) {
    const returnOrigin = this.resolveReturnOrigin(returnTo);
    const { clientId, callbackUrl } = this.googleConfig();
    const state = randomBytes(32).toString('base64url');
    const nonce = randomBytes(32).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256')
      .update(verifier)
      .digest('base64url');
    const stateCookie = Buffer.from(
      JSON.stringify({
        state,
        nonce,
        verifier,
        returnOrigin,
        createdAt: Date.now(),
      } satisfies OAuthState),
    ).toString('base64url');
    const authorizationUrl = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
    authorizationUrl.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();

    return { authorizationUrl: authorizationUrl.toString(), stateCookie };
  }

  safeReturnOrigin(returnTo?: string) {
    if (!returnTo) return getFrontendOrigins()[0];
    try {
      const origin = new URL(returnTo).origin;
      return isAllowedFrontendOrigin(origin)
        ? origin
        : getFrontendOrigins()[0];
    } catch {
      return getFrontendOrigins()[0];
    }
  }

  failureRedirectUrl(
    returnOrigin: string | undefined,
    reason: GoogleOAuthFailureReason,
  ) {
    const safeOrigin =
      returnOrigin && isAllowedFrontendOrigin(returnOrigin)
        ? returnOrigin
        : getFrontendOrigins()[0];
    const redirect = new URL('/login', safeOrigin);
    redirect.searchParams.set('google', 'error');
    redirect.searchParams.set('reason', reason);
    return redirect.toString();
  }

  successRedirectUrl(returnOrigin: string) {
    const safeOrigin = isAllowedFrontendOrigin(returnOrigin)
      ? returnOrigin
      : getFrontendOrigins()[0];
    const redirect = new URL('/login', safeOrigin);
    redirect.searchParams.set('google', 'success');
    return redirect.toString();
  }

  returnOriginFromCookie(cookieValue?: string) {
    const state = this.parseStateCookie(cookieValue);
    return state && isAllowedFrontendOrigin(state.returnOrigin)
      ? state.returnOrigin
      : undefined;
  }

  async complete(
    authorizationCode: string | undefined,
    returnedState: string | undefined,
    cookieValue: string | undefined,
    providerError?: string,
  ) {
    const state = this.parseStateCookie(cookieValue);
    const returnOrigin = state?.returnOrigin;
    if (
      !state ||
      typeof returnOrigin !== 'string' ||
      !isAllowedFrontendOrigin(returnOrigin) ||
      Date.now() - state.createdAt > STATE_COOKIE_MAX_AGE_MS ||
      Date.now() < state.createdAt ||
      !this.safeStringEquals(state.state, returnedState)
    ) {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    }

    if (providerError) {
      throw new GoogleOAuthFlowError(
        providerError === 'access_denied' ? 'cancelled' : 'failed',
        returnOrigin,
      );
    }
    if (
      !authorizationCode ||
      authorizationCode.length > 4096 ||
      !/^[\w./~-]+$/.test(authorizationCode)
    ) {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    }

    const { clientId, clientSecret, callbackUrl } = this.googleConfig();
    const tokenResponse = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: authorizationCode,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: 'authorization_code',
        code_verifier: state.verifier,
      }),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    });
    if (!tokenResponse.ok) {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    }

    const tokenBody: unknown = await tokenResponse.json().catch(() => null);
    if (
      !tokenBody ||
      typeof tokenBody !== 'object' ||
      !('id_token' in tokenBody) ||
      typeof tokenBody.id_token !== 'string'
    ) {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    }
    const identity = await this.verifyIdToken(
      tokenBody.id_token,
      clientId,
      state.nonce,
      returnOrigin,
    );
    return { identity, returnOrigin };
  }

  private async verifyIdToken(
    idToken: string,
    clientId: string,
    nonce: string,
    returnOrigin: string,
  ) {
    let payload;
    try {
      ({ payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: clientId,
        algorithms: ['RS256'],
        maxTokenAge: '5 minutes',
        requiredClaims: ['nonce', 'email_verified', 'email', 'sub'],
      }));
    } catch {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    }

    if (
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      typeof payload.email !== 'string' ||
      payload.email_verified !== true ||
      typeof payload.nonce !== 'string' ||
      !this.safeStringEquals(nonce, payload.nonce)
    ) {
      throw new GoogleOAuthFlowError('failed', returnOrigin);
    }
    return {
      subject: payload.sub,
      email: payload.email,
      emailVerified: true,
      name: typeof payload.name === 'string' ? payload.name : null,
    };
  }

  private googleConfig() {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    const callbackValue = process.env.GOOGLE_CALLBACK_URL?.trim();
    if (
      !clientId ||
      !clientSecret ||
      !callbackValue ||
      clientId.startsWith('your-') ||
      clientSecret.startsWith('your-')
    ) {
      throw new ServiceUnavailableException('Google sign-in is not configured');
    }

    let callbackUrl: URL;
    try {
      callbackUrl = new URL(callbackValue);
    } catch {
      throw new BadRequestException('GOOGLE_CALLBACK_URL must be a valid URL');
    }
    const isLocalHttp =
      callbackUrl.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(callbackUrl.hostname);
    if (
      callbackUrl.username ||
      callbackUrl.password ||
      callbackUrl.hash ||
      (callbackUrl.protocol !== 'https:' &&
        !(process.env.NODE_ENV !== 'production' && isLocalHttp))
    ) {
      throw new BadRequestException(
        'GOOGLE_CALLBACK_URL must use HTTPS outside local development',
      );
    }

    return { clientId, clientSecret, callbackUrl: callbackUrl.toString() };
  }

  private resolveReturnOrigin(returnTo?: string) {
    if (!returnTo) return getFrontendOrigins()[0];
    let origin: string;
    try {
      origin = new URL(returnTo).origin;
    } catch {
      throw new BadRequestException('Invalid Google sign-in return URL');
    }
    if (!isAllowedFrontendOrigin(origin)) {
      throw new BadRequestException('Google sign-in return URL is not allowed');
    }
    return origin;
  }

  private parseStateCookie(cookieValue?: string): OAuthState | null {
    if (!cookieValue || cookieValue.length > 2048) return null;
    try {
      const value: unknown = JSON.parse(
        Buffer.from(cookieValue, 'base64url').toString('utf8'),
      );
      if (
        !value ||
        typeof value !== 'object' ||
        !('state' in value) ||
        typeof value.state !== 'string' ||
        !('nonce' in value) ||
        typeof value.nonce !== 'string' ||
        !('verifier' in value) ||
        typeof value.verifier !== 'string' ||
        !('returnOrigin' in value) ||
        typeof value.returnOrigin !== 'string' ||
        !('createdAt' in value) ||
        typeof value.createdAt !== 'number'
      ) {
        return null;
      }
      return {
        state: value.state,
        nonce: value.nonce,
        verifier: value.verifier,
        returnOrigin: value.returnOrigin,
        createdAt: value.createdAt,
      };
    } catch {
      return null;
    }
  }

  private safeStringEquals(expected: string, supplied?: string) {
    if (!supplied) return false;
    const expectedBytes = Buffer.from(expected);
    const suppliedBytes = Buffer.from(supplied);
    return (
      expectedBytes.length === suppliedBytes.length &&
      timingSafeEqual(expectedBytes, suppliedBytes)
    );
  }
}
