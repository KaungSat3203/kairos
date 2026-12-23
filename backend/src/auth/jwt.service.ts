import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';

export interface AccessTokenPayload {
  sub: string;
  email: string;
}

@Injectable()
export class JwtService {
  private readonly secret: Uint8Array;
  private readonly expiresInSeconds: number;

  constructor() {
    const secret =
      process.env.JWT_SECRET ??
      (process.env.NODE_ENV === 'production'
        ? undefined
        : 'development-only-jwt-secret-change-me');

    if (!secret) {
      throw new Error('JWT_SECRET is required in production');
    }
    if (secret.length < 32) {
      throw new Error('JWT_SECRET must contain at least 32 characters');
    }

    this.secret = new TextEncoder().encode(secret);
    const expiresIn = Number(process.env.JWT_EXPIRES_IN_SECONDS ?? '900');
    if (!Number.isInteger(expiresIn) || expiresIn < 60) {
      throw new Error(
        'JWT_EXPIRES_IN_SECONDS must be an integer of at least 60',
      );
    }
    this.expiresInSeconds = expiresIn;
  }

  async sign(payload: AccessTokenPayload): Promise<string> {
    return new SignJWT({ email: payload.email })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(payload.sub)
      .setIssuedAt()
      .setExpirationTime(`${this.expiresInSeconds}s`)
      .sign(this.secret);
  }

  async verify(token: string): Promise<AccessTokenPayload> {
    const { payload } = await jwtVerify(token, this.secret, {
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw new Error('Invalid access token payload');
    }
    return { sub: payload.sub, email: payload.email };
  }
}
