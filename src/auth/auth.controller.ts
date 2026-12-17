import {
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Redirect,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * Step 1 — Angular calls this and redirects the browser to the returned authUrl.
   * GET /auth/outlook/login?accountId=1
   */
  @Get(':provider/login')
  async login(
    @Param('provider') provider: string,
    @Query('accountId', ParseIntPipe) accountId: number,
    @Res() res: Response,
  ): Promise<void> {
    const authUrl = await this.authService.getAuthUrl(provider, accountId);
    res.redirect(authUrl);
  }

  /**
   * Step 2 — Microsoft redirects here after successful login.
   * GET /auth/outlook/callback?code=...&state=...
   * Stores tokens and redirects the browser back to the Angular success page.
   */
  @Get(':provider/callback')
  @Redirect()
  async callback(
    @Param('provider') provider: string,
    @Query('code') code: string,
    @Query('state') state: string,
  ): Promise<{ url: string }> {
    const { accountId } = await this.authService.handleCallback(provider, code, state);
    return { url: `http://localhost:4200/auth-success?accountId=${accountId}` };
  }

  /**
   * Disconnect (revoke stored tokens) for an account.
   * DELETE /auth/:accountId/tokens
   */
  @Delete(':accountId/tokens')
  async disconnect(@Param('accountId', ParseIntPipe) accountId: number): Promise<void> {
    await this.authService.disconnectAccount(accountId);
  }
}
