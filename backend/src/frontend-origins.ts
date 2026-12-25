const DEFAULT_FRONTEND_ORIGINS = [
  'https://thekairos-keys.vercel.app',
  'http://localhost:3001',
];

export function getFrontendOrigins(
  configuredOrigins = process.env.FRONTEND_URL,
) {
  const origins = configuredOrigins
    ? configuredOrigins.split(',').map((origin) => origin.trim())
    : DEFAULT_FRONTEND_ORIGINS;

  return [...new Set(origins.map((origin) => new URL(origin).origin))];
}

export function isAllowedFrontendOrigin(origin: string) {
  let requestOrigin: string;
  try {
    requestOrigin = new URL(origin).origin;
  } catch {
    return false;
  }
  return getFrontendOrigins().includes(requestOrigin);
}
