import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const passwordService = new PasswordService();

  it('hashes a password and verifies the matching value', async () => {
    const passwordHash = await passwordService.hash('a-strong-password');

    expect(passwordHash).toMatch(/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/);
    await expect(
      passwordService.verify('a-strong-password', passwordHash),
    ).resolves.toBe(true);
  });

  it('rejects a different password and malformed hashes', async () => {
    const passwordHash = await passwordService.hash('a-strong-password');

    await expect(
      passwordService.verify('a-different-password', passwordHash),
    ).resolves.toBe(false);
    await expect(
      passwordService.verify('a-strong-password', 'invalid'),
    ).resolves.toBe(false);
  });
});
