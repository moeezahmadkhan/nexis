import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtOptionalAuthGuard extends AuthGuard('jwt') {
  /**
   * Swallow errors and return `null` when there is no/invalid token
   * so the route remains public, but `req.user` is set when a valid
   * Bearer token is provided.
   */
  handleRequest(err: any, user: any /*, info?: any, ctx?: any */) {
    if (err) {
      // ignore auth errors for this optional guard
      return null;
    }
    return user || null;
  }
}
