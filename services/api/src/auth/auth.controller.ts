import { Body, Controller, Get, HttpCode, Inject, Ip, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { AuthConfig } from '@app/config';
import { AUTH_CFG } from '../infra/tokens.js';
import { AuthGuard, type AuthedRequest } from './auth.guard.js';
import { BadInput, Unauthorized } from './errors.js';
import { OtpService } from './otp.service.js';
import { normalizeIdentifier, type Identifier } from './pii.js';
import { TokenService } from './token.service.js';
import { UsersService } from './users.service.js';

const idBody = z.object({ phone: z.string().max(20).optional(), email: z.string().max(254).optional() }).strict();
const verifyBody = idBody.extend({ code: z.string().regex(/^\d{4,8}$/), consentNoticeVersion: z.string().max(40) }).strict();
const refreshBody = z.object({ refreshToken: z.string().min(20).max(200) }).strict();

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = schema.safeParse(body);
  if (!r.success) throw new BadInput('invalid_body');
  return r.data;
}
function ident(b: { phone?: string | undefined; email?: string | undefined }): Identifier {
  try { return normalizeIdentifier({ ...(b.phone !== undefined ? { phone: b.phone } : {}), ...(b.email !== undefined ? { email: b.email } : {}) }); } catch { throw new BadInput('invalid_identifier'); }
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
    @Inject(AUTH_CFG) private readonly cfg: AuthConfig,
  ) {}

  @Post('otp/request')
  @HttpCode(202)
  async request(@Body() body: unknown, @Ip() ip: string) {
    await this.otp.request(ident(parse(idBody, body)), ip);
    return { status: 'sent' };
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verify(@Body() body: unknown) {
    const b = parse(verifyBody, body);
    if (b.consentNoticeVersion !== this.cfg.consent_notice_version) throw new BadInput('consent_notice_outdated');
    const id = ident(b);
    if (!(await this.otp.verify(id, b.code))) throw new Unauthorized('otp_invalid');
    const user = await this.users.upsertWithConsent(id, b.consentNoticeVersion);
    return { ...(await this.tokens.issue(user.id)), newUser: user.created };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body() body: unknown) {
    return this.tokens.rotate(parse(refreshBody, body).refreshToken);
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async logout(@Req() req: AuthedRequest) {
    await this.tokens.revokeFamily(req.auth.familyId, 'logout');
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() req: AuthedRequest) {
    return this.users.profile(req.auth.userId);
  }
}
