import { Injectable, UnauthorizedException } from '@nestjs/common';
import { decode, JwtPayload } from 'jsonwebtoken';
import * as process from 'process';
import { AccessTokenService } from '../access-token/access-token.service';
import { MembersService } from '../members/members.service';

@Injectable()
export class SsoService {
  constructor(
    private readonly accessTokenService: AccessTokenService,
    private readonly membersService: MembersService,
  ) {}

  /**
   * Creates a Tower token for the owner of the ID token.
   *
   * @param {string} idToken - ID token, which has to be already verified.
   * @return Tower access token and its time to live in seconds.
   */
  async login(idToken: string) {
    const claims = decode(idToken) as JwtPayload;
    const field = process.env.OIDC_USERNAME_SOURCE_FIELD;
    const username = claims[field];

    if (typeof username !== 'string' || !username) {
      throw new UnauthorizedException(
        'SSO username is missing, check OIDC_USERNAME_SOURCE_FIELD',
      );
    }

    if (field === 'email' && claims.email_verified === false) {
      throw new UnauthorizedException('SSO email is not verified');
    }

    const ttl = Math.max(claims.exp - Math.floor(Date.now() / 1000), 1);

    return this.createSession(
      `${claims.iss}|${claims.sub}`,
      username,
      ttl,
      true,
    );
  }

  /**
   * Creates a Tower token for an SSO account.
   *
   * @param {string} ssoSubject - The unique ID of the SSO account.
   * @param {string} username - The username provided by the SSO.
   * @param {number} ttl - Time to live of the token, in seconds.
   * @param {boolean} bindExisting - See MembersService.findOrCreateSsoMember.
   */
  async createSession(
    ssoSubject: string,
    username: string,
    ttl: number,
    bindExisting = false,
  ) {
    const member = await this.membersService.findOrCreateSsoMember(
      ssoSubject,
      username,
      bindExisting,
    );

    const token = await this.accessTokenService.createAccessToken(
      ttl,
      member.id,
    );

    return { token, ttl };
  }
}
