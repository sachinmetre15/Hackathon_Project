import type { NextFunction, Request, Response } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthenticatedUser } from '../types/domain.js';
import type { SupabaseClients } from '../lib/supabase.js';
import { UnauthorizedError } from '../utils/errors.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  supabase?: SupabaseClient;
  accessToken?: string;
}

/**
 * Extracts and verifies the Supabase Auth Bearer JWT on every protected route.
 * Attaches `req.user` and a RLS-scoped `req.supabase` client.
 */
export function createAuthMiddleware(clients: SupabaseClients) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or invalid Authorization Bearer token');
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        throw new UnauthorizedError('Empty Authorization Bearer token');
      }

      const user = await clients.verifyToken(token);
      if (!user) {
        throw new UnauthorizedError('Invalid or expired authentication token');
      }

      req.user = user;
      req.accessToken = token;
      req.supabase = clients.createUserClient(token);
      next();
    } catch (err) {
      next(err);
    }
  };
}
