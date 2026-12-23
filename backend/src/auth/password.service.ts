import { Injectable } from '@nestjs/common';
import {
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(nodeScrypt);
const KEY_LENGTH = 64;

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const key = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
    return `scrypt:${salt}:${key.toString('hex')}`;
  }

  async verify(password: string, passwordHash: string): Promise<boolean> {
    const [algorithm, salt, storedKeyHex, ...unexpected] =
      passwordHash.split(':');

    if (algorithm !== 'scrypt' || !salt || !storedKeyHex || unexpected.length) {
      return false;
    }

    const storedKey = Buffer.from(storedKeyHex, 'hex');
    if (storedKey.length !== KEY_LENGTH) {
      return false;
    }

    const derivedKey = (await scrypt(password, salt, KEY_LENGTH)) as Buffer;
    return timingSafeEqual(storedKey, derivedKey);
  }
}
