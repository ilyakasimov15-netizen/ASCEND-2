import { verifyAccessToken } from './security.js';

export function requireAuth(secret) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const match = header.match(/^Bearer\s+(.+)$/i);
    if (!match) return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    try {
      const claims = verifyAccessToken(match[1], secret);
      req.auth = { userId: claims.sub, email: claims.email };
      return next();
    } catch {
      return res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Access token is invalid or expired' } });
    }
  };
}
