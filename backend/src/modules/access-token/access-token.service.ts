import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ProjectionType, Types } from 'mongoose';
import { AccessToken, AccessTokenDocument } from './access-token.schema';
import { sign, verify } from 'jsonwebtoken';
import { Statement } from '../../helpers/clauses';
import { filterTranslator } from '../../helpers/filterTranslator';
import { Cron } from '@nestjs/schedule';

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
        this.logger.error(e);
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
  async createAccessToken(ttl: number, userId: string): Promise<string> {
    const newToken = await this.accessTokenModel.create({
      ttl: ttl,
      userId: userId as any,
    });

    if (ttl === -1) {
      return this.signTechnicalAccessToken(newToken.id);
    } else {
      return sign(
        {
          iss: 'Tower',
          nonce: newToken.id,
          exp: Math.floor(Date.now() / 1000) + ttl,
        },
        process.env.SECRET,
      );
    }
  }

  /**
   * Signs a technical access token by generating a signature with the provided token ID and a secret.
   *
   * @param {string} tokenId - The unique identifier of the token to be signed.
   * @return {Promise<string>} A promise that resolves to the signed token as a string.
   */
  async signTechnicalAccessToken(tokenId: string) {
    return sign(
      {
        nonce: tokenId,
      },
      process.env.SECRET,
    );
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
            $or: [
              {
                $lte: ['expirationDate', '$$NOW'],
              },
              {
                ttl: -1,
              },
            ],
          },
        },
      },
    ]);

    if (token[0]) {
      return this.accessTokenModel.populate(token[0], 'userId');
    }

    return null;
  }

  /**
   * Verifies the validity of a given JSON Web Token (JWT) using the specified secret.
   *
   * @param {string} token - The JWT token to be verified.
   * @return {object|boolean} Returns the decoded payload of the token if verification is successful, or false if verification fails.
   */
  verifyJWTToken(token: string) {
    try {
      return verify(token, process.env.SECRET);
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
    const newFilter = filterTranslator(filter);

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
