"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sessionCookieOptions = void 0;
const sessionCookieOptions = () => ({
    httpOnly: true,
    // Only enable this opt-in for disposable HTTP environments.
    secure: process.env.NODE_ENV === 'production' && process.env.ALLOW_INSECURE_COOKIES !== 'true',
    sameSite: 'lax',
    path: '/',
});
exports.sessionCookieOptions = sessionCookieOptions;
//# sourceMappingURL=session-cookie.js.map