import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { decode, JwtPayload } from 'jsonwebtoken';
import { Model } from 'mongoose';
import * as process from 'process';
import { saveAudit } from '../../helpers/auditHelper';
import { AccessTokenService } from '../access-token/access-token.service';
import { Audit, AuditDocument } from '../audits/audits.schema';
import { MembersService } from '../members/members.service';

@Injectable()
export class SsoService {
  private readonly logger = new Logger(SsoService.name);

  constructor(
    @InjectModel(Audit.name) private readonly auditModel: Model<AuditDocument>,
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

    return { token, ttl, userId: member.id as string };
  }

  /**
   * Saves a login to the audit log. The request itself is not saved, it contains
   * codes and tokens.
   *
   * @param {string} provider - 'sso' or a name of an OAuth provider.
   * @param {object} result - ID of the member, or the reason of the failure.
   */
  async audit(
    provider: string,
    result: { userId?: string; username?: string; error?: string },
  ) {
    const pathname =
      provider === 'sso' ? '/sso/callback' : `/sso/${provider}/callback`;

    await saveAudit(
      this.auditModel,
      this.logger,
      {
        _parsedUrl: { pathname },
        method: provider === 'sso' ? 'POST' : 'GET',
        query: {},
        body: result.username ? { username: result.username } : undefined,
        // The name is the user's only when signing in succeeded
        __userData: {
          _id: result.userId,
          username: result.userId ? result.username : undefined,
        },
      },
      result.error
        ? { status: 'ERROR', statusCode: 401, errorDescription: result.error }
        : { status: 'SUCCESS', statusCode: 302 },
    );
  }
}
