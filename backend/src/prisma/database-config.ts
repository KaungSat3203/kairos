const POSTGRES_PROTOCOLS = new Set(['postgres:', 'postgresql:']);

export function validateDatabaseUrl(value: string | undefined): string {
  if (!value) {
    throw new Error('DATABASE_URL is required.');
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL connection URL.');
  }

  if (!POSTGRES_PROTOCOLS.has(url.protocol)) {
    throw new Error(
      'DATABASE_URL must use the postgres: or postgresql: protocol.',
    );
  }

  if (!url.hostname || url.pathname.length <= 1) {
    throw new Error(
      'DATABASE_URL must include a hostname and database name.',
    );
  }

  return value;
}
