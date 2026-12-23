import { validateDatabaseUrl } from './database-config.js';

describe('validateDatabaseUrl', () => {
  it('requires a configured value', () => {
    expect(() => validateDatabaseUrl(undefined)).toThrow(
      'DATABASE_URL is required.',
    );
  });

  it('rejects malformed URLs without echoing their contents', () => {
    expect(() => validateDatabaseUrl('not-a-url-with-secret')).toThrow(
      'DATABASE_URL must be a valid PostgreSQL connection URL.',
    );
  });

  it('rejects non-PostgreSQL protocols', () => {
    expect(() => validateDatabaseUrl('https://db.example/tasks')).toThrow(
      'DATABASE_URL must use the postgres: or postgresql: protocol.',
    );
  });

  it('requires a hostname and database name', () => {
    expect(() => validateDatabaseUrl('postgresql:///tasks')).toThrow(
      'DATABASE_URL must include a hostname and database name.',
    );
    expect(() => validateDatabaseUrl('postgresql://db.example')).toThrow(
      'DATABASE_URL must include a hostname and database name.',
    );
  });

  it('accepts PostgreSQL URLs and returns the original value', () => {
    const connectionString =
      'postgresql://user:secret@db.example:5432/tasks?sslmode=require';

    expect(validateDatabaseUrl(connectionString)).toBe(connectionString);
    expect(
      validateDatabaseUrl('postgres://user@localhost:5432/tasks'),
    ).toBe('postgres://user@localhost:5432/tasks');
  });
});
