import { HttpException, HttpStatus } from '@nestjs/common';

export class TooMany extends HttpException {
  constructor(code: string, retryAfterSec?: number) { super({ code, ...(retryAfterSec ? { retryAfterSec } : {}) }, HttpStatus.TOO_MANY_REQUESTS); }
}
export class Unauthorized extends HttpException {
  constructor(code: string) { super({ code }, HttpStatus.UNAUTHORIZED); }
}
export class BadInput extends HttpException {
  constructor(code: string) { super({ code }, HttpStatus.BAD_REQUEST); }
}
