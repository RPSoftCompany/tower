import { effective, Snapshot } from '../sso/mappings';
import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, ProjectionType, Types } from 'mongoose';
import { AccessToken, AccessTokenDocument } from './access-token.schema';
import { decode, sign, verify } from 'jsonwebtoken';
import { jwtSigningKey, jwtVerificationKey } from '../../crypto/keys';
import { Statement } from '../../helpers/clauses';
import { CONTRACTS, filterTranslator } from '../../helpers/filterTranslator';
import { Cron } from '@nestjs/schedule';
import { errorForLog } from '../../helpers/errorForLog';

// Every token Tower signs names it as its issuer
const ISSUER = 'Tower';

/**
 * A token signed with the active JWT key of the keyring, which it names.
 */
const signWithKeyring = (payload: object) => {
  const { id, key } = jwtSigningKey();
  return sign({ ...payload, iss: ISSUER }, key, {
    algorithm: 'HS256',
    keyid: id,
  });
};

@Injectable()
export class AccessTokenService {
  private readonly logger = new Logger(AccessTokenService.name);

  constructor(
    @InjectModel(AccessToken.name)
    private accessTokenModel: Model<AccessTokenDocument>,
  ) {}

  @Cron('0 0,15,30,45 * * * *')
  async tokenCleanup() {
    const expired = await this.accessTokenModel.aggregate([
      {
        $match: {
          ttl: {
            $exists: true,
            $ne: -1,
          },
          created: {
            $exists: true,
          },
        },
      },
      {
        $project: {
          id: 1,
          expirationDate: {
            $dateAdd: {
              startDate: '$created',
              unit: 'second',
              amount: '$ttl',
            },
          },
        },
      },
      {
        $match: {
          $expr: {
            $lte: ['$expirationDate', '$$NOW'],
          },
        },
      },
    ]);

    for (const el of expired) {
      try {
        await this.accessTokenModel.findByIdAndDelete(el._id);
      } catch (e) {
        this.logger.error(errorForLog(e));
      }
    }

    this.logger.debug(
      `Token cleanup completed, ${expired.length} tokens removed`,
    );
  }

  /**
   * Generates and returns a new access token.
   *
   * @param {number} ttl - The time-to-live (TTL) of the token in seconds. Use -1 for a technical access token.
   * @param {string} userId - The ID of the user associated with the token.
   * @return {Promise<string>} A promise that resolves to the generated access token as a string.
   */
  async createAccessToken(
    ttl: number,
    userId: string,
    providerId?: string,
    session?: ClientSession,
    membership?: Snapshot,
  ): Promise<string> {
    if (providerId && ttl <= 0) throw new Error('Invalid SSO session lifetime');
    const [newToken] = await this.accessTokenModel.create(
      [{ ttl, userId: userId as any, providerId, membership }],
      { session },
    );

    if (ttl === -1) {
      return this.signTechnicalAccessToken(newToken.id);
    } else {
      return signWithKeyring({
        nonce: newToken.id,
        exp: Math.floor(Date.now() / 1000) + ttl,
      });
    }
  }

  /**
   * Signs a technical access token by generating a signature with the provided token ID and a secret.
   *
   * @param {string} tokenId - The unique identifier of the token to be signed.
   * @return {Promise<string>} A promise that resolves to the signed token as a string.
   */
  async signTechnicalAccessToken(tokenId: string) {
    return signWithKeyring({ nonce: tokenId });
  }

  /**
   * Validates a token by checking its expiration date and other properties.
   *
   * @param {string} tokenId - The unique identifier of the token to be validated.
   * @return {Promise<AccessToken|null>} A promise that resolves to the AccessToken object if the token is valid, or null if it is invalid or expired.
   */
  async validateToken(tokenId: string): Promise<AccessToken> | null {
    const token = await this.accessTokenModel.aggregate([
      {
        $match: { _id: tokenId },
      },
      {
        $project: {
          userId: true,
          providerId: true,
          membership: true,
          ttl: true,
          expirationDate: {
            $dateAdd: {
              startDate: '$created',
              unit: 'second',
              amount: '$ttl',
            },
          },
        },
      },
      {
        // Valid until it expires; technical tokens (ttl -1) never expire
        $match: {
          $expr: {
            $or: [{ $eq: ['$ttl', -1] }, { $gt: ['$expirationDate', '$$NOW'] }],
          },
        },
      },
    ]);

    if (token[0]) {
      const row = await this.accessTokenModel.populate(token[0], 'userId');
      if (row.providerId && row.ttl > 0) {
        row.membership ??= { providerId: row.providerId, securityRevision: 0 };
        if (row.membership.providerId !== row.providerId) return null;
        (row as any).effective = await effective(
          this.accessTokenModel.db.db,
          row.userId,
          row.membership,
        );
      }
      return row;
    }

    return null;
  }

  /**
   * What the open single sign-on sessions of a user grant now. A session that
   * would be refused is left out. No ids: they are the secret part of a token.
   */
  async sessionAccess(member: { _id: Types.ObjectId }) {
    const rows: Pick<AccessToken, 'providerId' | 'membership' | 'created'>[] =
      await this.accessTokenModel.aggregate([
        {
          $match: {
            userId: member._id,
            ttl: { $gt: 0 },
            providerId: { $type: 'string' },
          },
        },
        {
          $project: {
            _id: false,
            providerId: true,
            membership: true,
            created: true,
            expires: {
              $dateAdd: {
                startDate: '$created',
                unit: 'second',
                amount: '$ttl',
              },
            },
          },
        },
        { $match: { $expr: { $gt: ['$expires', '$$NOW'] } } },
        { $sort: { created: -1 } },
      ]);
    const sessions = [];
    // Sessions with the same verified memberships grant the same
    const known = new Map<string, ReturnType<typeof effective>>();
    for (const row of rows) {
      const snapshot = row.membership ?? {
        providerId: row.providerId,
        securityRevision: 0,
      };
      if (snapshot.providerId !== row.providerId) continue;
      const key = JSON.stringify(snapshot);
      if (!known.has(key))
        known.set(
          key,
          effective(this.accessTokenModel.db.db, member, snapshot),
        );
      try {
        const { groups, external, roles } = await known.get(key);
        sessions.push({
          signedInAt: row.created,
          expiresAt: (row as any).expires as Date,
          groups,
          external,
          permissions: roles,
        });
      } catch (e) {
        if (!(e instanceof UnauthorizedException)) throw e;
      }
    }
    return sessions;
  }

  /**
   * Verifies the validity of a given JSON Web Token (JWT) using the specified secret.
   *
   * @param {string} token - The JWT token to be verified.
   * @return {object|boolean} Returns the decoded payload of the token if verification is successful, or false if verification fails.
   */
  verifyJWTToken(token: string) {
    try {
      // The key named by the token, only of the keyring and only HS256
      const header = decode(token, { complete: true })?.header;
      const key = jwtVerificationKey(header?.kid);
      if (!key || header?.alg !== 'HS256') {
        return false;
      }
      return verify(token, key, { algorithms: ['HS256'], issuer: ISSUER });
    } catch (e) {
      return false;
    }
  }

  /**
   * Finds and retrieves a list of access tokens based on the specified filter criteria.
   *
   * @param {Statement} [filter] - Optional filter criteria for querying the database.
   * @return {Promise<Array<AccessToken>>} A promise that resolves to an array of access tokens matching the filter criteria.
   */
  async find(filter?: Statement): Promise<Array<AccessToken>> {
    const newFilter = filterTranslator(filter, CONTRACTS.accessToken);

    return this.accessTokenModel.find(
      newFilter.where,
      newFilter.fields as ProjectionType<any>,
      {
        sort: newFilter.order,
        limit: newFilter.limit,
        skip: newFilter.skip,
      },
    );
  }

  async logout(id: string) {
    return this.accessTokenModel.findByIdAndDelete(id);
  }

  /**
   * Ends all sessions of a user. Tokens of technical users are not removed.
   *
   * @param {string} userId - The ID of the user.
   * @param {string} [exceptTokenId] - The ID of a session that should be kept.
   */
  async endSessions(userId: string, exceptTokenId?: string) {
    await this.accessTokenModel.deleteMany({
      userId: new Types.ObjectId(userId) as any,
      ttl: { $ne: -1 },
      _id: { $ne: exceptTokenId ?? null },
    });
  }

  async createTechnicalUserToken(id: string, createNewToken: boolean) {
    await this.accessTokenModel.deleteMany({
      userId: new Types.ObjectId(id) as any,
    });

    if (createNewToken) {
      return await this.createAccessToken(-1, id);
    }
  }
}
