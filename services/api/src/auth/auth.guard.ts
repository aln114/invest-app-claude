import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { Unauthorized } from './errors.js';
import { TokenService } from './token.service.js';

export interface AuthedRequest extends Request { auth: { userId: string; familyId: string } }

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const h = req.headers.authorization ?? '';
    if (!h.startsWith('Bearer ')) throw new Unauthorized('missing_token');
    req.auth = await this.tokens.verifyAccess(h.slice(7));
    return true;
  }
}
