export const sessionCookieOptions = () => ({
  httpOnly: true,
  // Only enable this opt-in for disposable HTTP environments.
  secure: process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_COOKIES !== 'true',
  sameSite: 'lax' as const,
  path: '/',
});
