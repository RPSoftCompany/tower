import { Controller, Get, NotFoundException, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { getOAuthProviders } from './oauth';
import { isSsoConfigured } from './sso.config';

@ApiTags('SSO')
@Controller('sso')
export class SsoController {
  @Get('login')
  ssoLogin() {
    // Handled by express-openid-connect
    throw new NotFoundException('SSO is not configured');
  }

  @Get('available')
  isSsoAvailable() {
    return isSsoConfigured();
  }

  /**
   * Login methods displayed by the UI
   */
  @Get('providers')
  getProviders() {
    return [...(isSsoConfigured() ? ['sso'] : []), ...getOAuthProviders()];
  }

  /**
   * Verifies state, nonce, signature, issuer and audience of the ID token
   * and then calls afterCallback from the sso.config.ts
   */
  @Post('callback')
  async callback(@Res() res: any) {
    if (!res.oidc) {
      throw new NotFoundException('SSO is not configured');
    }

    await res.oidc.callback();
  }
}
