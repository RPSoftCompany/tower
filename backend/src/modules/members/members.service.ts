import { decryptCredential } from '../../crypto/secrets';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { CreateMemberDto, memberType } from './dto/create-member.dto';
import { UpdateMemberDto } from './dto/update-member.dto';
import { Member, MemberDocument } from './member.schema';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ProjectionType, Types } from 'mongoose';
import { LoginDto } from './dto/login.dto';
import { LoginLimiter } from './loginLimiter';
import {
  dummyVerification,
  hashPassword,
  passwordBytes,
  verifyPassword,
} from '../../crypto/passwords';
import { randomBytes } from 'crypto';
import { AccessTokenService } from '../access-token/access-token.service';
import { LDAP } from '../connections/ldapConnection.schema';
import { authenticate } from 'ldap-authentication';
import { CRUDExceptionWrapper } from '../../helpers/crudHelpers';
import { CONTRACTS, filterTranslator } from '../../helpers/filterTranslator';
import { Statement } from '../../helpers/clauses';
import { UpsertMemberDto } from './dto/upsert-member.dto';
import { Connection } from '../connections/connections.schema';
import { ConnectionsModule } from '../connections/connections.module';
import process from 'process';
import { errorForLog, messageForLog } from '../../helpers/errorForLog';
import { tokenTtl } from '../../helpers/settings';

const INVALID_PASSWORD =
  'The password must be at most 1024 bytes of valid text';

/**
 * Refuses a new password that cannot be hashed (see passwordBytes).
 */
const assertPassword = (password: unknown) => {
  if (password !== undefined && password !== null && !passwordBytes(password)) {
    throw new BadRequestException(INVALID_PASSWORD);
  }
};

@Injectable()
export class MembersService implements OnModuleInit {
  private readonly logger = new Logger(MembersService.name);
  private ldapConnection: null | LDAP;
  private ldapInitialized: boolean;
  private readonly loginLimiter = new LoginLimiter();

  /**
   * Constructor for initializing the service with required models and services.
   *
   * @param {Model<MemberDocument>} memberModel - The model representing the Member collection.
   * @param {Model<ConnectionsModule>} connectionsModel - The model representing the Connections collection.
   * @param {AccessTokenService} accessTokenService - The service handling access token-related operations.
   *
   * @return {void} Initializes the LDAP connection and state for the class instance.
   */
  constructor(
    @InjectModel(Member.name) private memberModel: Model<MemberDocument>,
    @InjectModel(Connection.name)
    private connectionsModel: Model<ConnectionsModule>,
    @Inject(AccessTokenService)
    private readonly accessTokenService: AccessTokenService,
  ) {
    this.ldapConnection = null;
    this.ldapInitialized = false;

    this.initializeLdap().catch((e) => this.logger.error(errorForLog(e)));
  }

  /**
   * Initializes the module by performing necessary setup tasks.
   * This method checks for the existence of an admin user and logs the completion of the check.
   *
   * @return {Promise<void>} A promise that resolves when the initialization logic is completed.
   */
  async onModuleInit() {
    await this.checkIfAdminUserExists();
    this.logger.debug('Admin check finished');
  }

  /**
   * Checks if an admin user exists in the system. If no admin user is found,
   * it will create one with the password from ADMIN_PASSWORD, or with a random one.
   *
   * @return {Promise<void>} A promise that resolves when the operation is complete.
   */
  async checkIfAdminUserExists() {
    let admin = await this.memberModel.findOne({ isAdmin: true }).exec();

    if (!admin) {
      admin = await this.memberModel.findOne({ username: 'admin' }).exec();

      if (admin) {
        // Older versions recognized it by the username. Not a method of the
        // model, because it would ignore an immutable field
        await this.memberModel.collection.updateOne(
          { _id: admin._id },
          { $set: { isAdmin: true } },
        );
      }
    }

    if (!admin) {
      const password =
        process.env.ADMIN_PASSWORD || randomBytes(18).toString('base64url');
      if (!passwordBytes(password)) {
        throw new Error(`ADMIN_PASSWORD: ${INVALID_PASSWORD}`);
      }

      await this.memberModel.create({
        type: memberType.LOCAL,
        username: 'admin',
        isAdmin: true,
        technicalUser: false,
        display: 'admin',
        newUser: true,
        password,
        groups: [],
        blocked: false,
      });

      if (!process.env.ADMIN_PASSWORD) {
        // Not a logger, because it would depend on the LOG_LEVEL
        console.log(
          `\nTower created the user "admin" with the password: ${password}\nIt will not be shown again.\n`,
        );
      }
    } else if ((await verifyPassword('admin', admin.password)).valid) {
      this.logger.error('================= ERROR ===================');
      this.logger.error('  User admin still has the default password');
      this.logger.error('===========================================');
    }
  }

  /**
   * Initializes the LDAP connection by retrieving the configuration from the connection model.
   * If available and enabled, sets the connection as the active LDAP connection.
   * Sets a flag indicating that the LDAP initialization process is complete.
   *
   * @return {Promise<void>} A promise that resolves when the LDAP initialization is complete.
   */
  async initializeLdap() {
    const connections: LDAP[] = await this.connectionsModel.find({
      system: 'LDAP',
    });

    if (connections && connections.length > 0) {
      const connection = connections[0];

      if (connection.enabled) {
        this.ldapConnection = connection;
      }
    }

    this.ldapInitialized = true;
  }

  /**
   * Authenticates a user with LDAP credentials.
   *
   * @param {string} username - The username of the user attempting to log in.
   * @param {string} password - The password of the user attempting to log in.
   * @return {Promise<boolean>} A promise that resolves to `true` if the authentication succeeds, and `false` otherwise.
   */
  async ldapLogin(username: string, password: string) {
    this.logger.debug('LDAP');

    await this.initializeLdap();

    if (!this.ldapConnection) {
      this.logger.debug('LDAP connection not initialized');
      return false;
    }

    try {
      return await authenticate({
        ldapOpts: { url: this.ldapConnection.url },
        adminDn: this.ldapConnection.bindDN,
        adminPassword: decryptCredential(
          this.ldapConnection,
          'bindCredentials',
        ),
        username: username,
        userPassword: password,
        userSearchBase: this.ldapConnection.searchBase,
        usernameAttribute: this.ldapConnection.usernameAttribute,
      });
    } catch (e) {
      // ignore
    }

    // Try with user data as adminDn
    return await authenticate({
      ldapOpts: { url: this.ldapConnection.url },
      adminDn: username,
      adminPassword: password,
      username: username,
      userPassword: password,
      userSearchBase: this.ldapConnection.searchBase,
      usernameAttribute: this.ldapConnection.usernameAttribute,
    });
  }

  /**
   * Creates a new member in the database using the provided data transfer object.
   *
   * @param {CreateMemberDto} createMemberDto - The data transfer object containing the details of the member to be created.
   * @return {Promise<Object>} A promise that resolves with the created member object.
   */
  async create(createMemberDto: CreateMemberDto) {
    assertPassword(createMemberDto.password);

    return CRUDExceptionWrapper(async () => {
      return await this.memberModel.create({
        ...createMemberDto,
        isAdmin: false,
      });
    });
  }

  /**
   * Finds and retrieves an array of members based on the provided filter criteria.
   *
   * @param {Statement} [filter] - The optional filter criteria used to narrow down the search results.
   * @return {Promise<Array<Member>>} A promise that resolves to an array of members matching the filter criteria.
   */
  find(filter?: Statement): Promise<Array<Member>> {
    const newFilter = filterTranslator(filter, CONTRACTS.member);

    return this.memberModel.find(
      newFilter.where,
      newFilter.fields as ProjectionType<any>,
      {
        sort: newFilter.order,
        limit: newFilter.limit,
        skip: newFilter.skip,
      },
    );
  }

  /**
   * Retrieves a single member by its unique identifier.
   *
   * @param {string} id - The unique identifier of the member to be retrieved.
   * @return {Promise<Member>} A promise that resolves to the member if found, or rejects if not found.
   */
  findOne(id: string): Promise<Member> {
    return this.memberModel.findById(id);
  }

  /**
   * Inserts or updates a member in the database. If a member with the specified ID exists,
   * it updates the member's details. Otherwise, creates a new member record.
   *
   * @param {string} id - The ID of the member to be inserted or updated.
   * @param {UpsertMemberDto} upsertMemberDto - The data transfer object containing the member's details.
   * @param {string} [currentTokenId] - The ID of a session that should be kept when the password changes.
   * @return {Promise<Object>} A promise that resolves to the updated or newly created member object.
   */
  async upsert(
    id: string,
    upsertMemberDto: UpsertMemberDto,
    currentTokenId?: string,
  ) {
    return CRUDExceptionWrapper(async () => {
      const existingMember = await this.memberModel.findById(id);
      if (existingMember) {
        return await this.saveMember(
          existingMember,
          upsertMemberDto,
          currentTokenId,
        );
      } else {
        return await this.create(upsertMemberDto as CreateMemberDto);
      }
    });
  }

  /**
   * Sets a user as a technical user or non-technical user and generates a technical user token.
   *
   * @param {string} id - The unique identifier of the user.
   * @param {boolean} techUser - A boolean indicating whether the user should be set as a technical user.
   * @return {Promise<any>} A promise that resolves with the created technical user token.
   */
  async setAsTechnicalUser(id: string, techUser: boolean) {
    await this.upsert(id, {
      technicalUser: techUser,
    });

    return await this.accessTokenService.createTechnicalUserToken(id, techUser);
  }

  /**
   * Updates an existing member in the database with the provided data.
   *
   * @param {string} id - The unique identifier of the member to update.
   * @param {UpdateMemberDto} updateMemberDto - An object containing the updated properties for the member.
   * @return {Promise<Object>} A promise that resolves to the updated member object, or an empty object if the member was not found.
   */
  async update(id: string, updateMemberDto: UpdateMemberDto) {
    return CRUDExceptionWrapper(async () => {
      const existingMember = await this.memberModel.findById(id);
      if (existingMember) {
        const values = Object.fromEntries(
          Object.entries(updateMemberDto).filter(
            ([key, value]) => key !== 'id' && value,
          ),
        );

        return await this.saveMember(existingMember, values);
      }

      return {};
    });
  }

  /**
   * Changes an existing member. If the password is different, all sessions are ended.
   *
   * @param {MemberDocument} member - The member to change.
   * @param {object} values - New values.
   * @param {string} [currentTokenId] - The ID of a session that should be kept.
   * @return {Promise<MemberDocument>} A promise that resolves to the changed member.
   */
  private async saveMember(
    member: MemberDocument,
    values: object,
    currentTokenId?: string,
  ) {
    const newPassword = values['password'];
    assertPassword(newPassword);

    // The same password again keeps the hash and the sessions
    const passwordChanged =
      newPassword !== undefined &&
      !(await verifyPassword(newPassword, member.password)).valid;

    for (const key in values) {
      if (key !== '_id' && (key !== 'password' || passwordChanged)) {
        member[key] = values[key];
      }
    }

    // It has to be a save, other methods do not hash the password
    const saved = await member.save();

    if (passwordChanged) {
      await this.accessTokenService.endSessions(member.id, currentTokenId);
    }

    return saved;
  }

  /**
   * Replaces an existing member's data with the provided updated data.
   *
   * @param {string} id - The unique identifier of the member to be updated.
   * @param {UpdateMemberDto} updateMemberDto - The object containing the updated member data.
   * @return {Promise<Member>} A promise that resolves to the updated member object.
   */
  async replace(id: string, updateMemberDto: UpdateMemberDto) {
    return CRUDExceptionWrapper(async () => {
      const existingMember = await this.memberModel.findById(id);

      return existingMember
        ? await this.saveMember(existingMember, updateMemberDto)
        : null;
    });
  }

  /**
   * Finds the member that belongs to an SSO account, or creates a new one.
   * Usernames come from claims which users may be able to edit, so members are
   * bound to the account ID, which never changes.
   *
   * @param {string} ssoSubject - The unique ID of the SSO account.
   * @param {string} username - The username provided by the SSO.
   * @param {boolean} bindExisting - Allows using a member created before the account IDs were stored.
   * @return {Promise<MemberDocument>} A promise that resolves to the member.
   * @throws {HttpException} Throws an exception if the username is already taken.
   */
  async findOrCreateSsoMember(
    ssoSubject: string,
    username: string,
    bindExisting = false,
  ) {
    const bound = await this.memberModel.findOne({ ssoSubject }).exec();

    if (bound) {
      return bound;
    }

    const member = await this.memberModel.findOne({ username }).exec();

    if (!member) {
      return (await this.create({
        type: memberType.OPEN_ID,
        display: username,
        blocked: false,
        groups: [],
        newUser: false,
        username,
        ssoSubject,
        password: randomBytes(32).toString('hex'),
        technicalUser: false,
      })) as MemberDocument;
    }

    if (
      !bindExisting ||
      member.type !== memberType.OPEN_ID ||
      member.ssoSubject
    ) {
      this.logger.error(
        `SSO account ${ssoSubject} cannot use the username ${username}, it belongs to another account`,
      );
      throw new HttpException(
        'Username is already used by another account',
        HttpStatus.UNAUTHORIZED,
      );
    }

    // Member created before the account IDs were stored
    member.ssoSubject = ssoSubject;
    return await member.save();
  }

  /**
   * Handles the login process for a user, supports both regular and LDAP-based authentication.
   * It validates user credentials, manages LDAP-specific logic, and generates access tokens if requested.
   *
   * @param {LoginDto} loginDto - The login details including username and password provided by the user.
   * @param {boolean} [issueToken] - Optional flag to indicate whether an access token should be issued. Defaults to true if not provided.
   * @param {string} [include] - Optional string to specify additional user information to include in the output, e.g., 'user'.
   * @param {string} [ip] - The IP address of the client.
   * @return {Promise<Object>} Returns a promise that resolves to the login response, which may include user details, a generated token, and token TTL.
   * @throws {HttpException} Throws an exception if the user is blocked or if the login credentials are invalid.
   */
  async login(
    loginDto: LoginDto,
    issueToken?: boolean,
    include?: string,
    ip?: string,
  ) {
    this.loginLimiter.check(ip, loginDto.username);

    try {
      const output = await this.authenticate(loginDto, issueToken, include);
      this.loginLimiter.success(ip, loginDto.username);
      return output;
    } catch (e) {
      if (e.status === HttpStatus.UNAUTHORIZED) {
        this.loginLimiter.failure(ip);
      }

      throw e;
    }
  }

  private async authenticate(
    loginDto: LoginDto,
    issueToken?: boolean,
    include?: string,
  ) {
    // Basic auth does not go through the LoginDto validation
    if (!loginDto.password || !passwordBytes(loginDto.password)) {
      throw new HttpException(
        'Invalid username or password',
        HttpStatus.UNAUTHORIZED,
      );
    }

    let member = await this.memberModel
      .findOne({
        username: loginDto.username,
      })
      .exec();

    // SSO members have no usable password, they can log in only through SSO
    if (member?.type === memberType.OPEN_ID) {
      await dummyVerification(loginDto.password);
      throw new HttpException(
        'Invalid username or password',
        HttpStatus.UNAUTHORIZED,
      );
    }

    let validLdapAuth = false;

    if (!member) {
      await this.initializeLdap();
    }

    if (
      this.ldapConnection &&
      loginDto.username !== 'admin' &&
      (!member || member.type === 'ldap')
    ) {
      try {
        validLdapAuth = await this.ldapLogin(
          loginDto.username,
          loginDto.password,
        );

        this.logger.debug(
          `LDAP login output: ${JSON.stringify(validLdapAuth)}`,
        );
      } catch (e) {
        this.logger.error(errorForLog(e));
      }
    }

    if (validLdapAuth && !member) {
      this.logger.debug('Creating LDAP user');
      member = await this.memberModel.create({
        type: 'ldap',
        blocked: false,
        display: Array.isArray(
          validLdapAuth[this.ldapConnection.displayAttribute],
        )
          ? validLdapAuth[this.ldapConnection.displayAttribute][0]
          : validLdapAuth[this.ldapConnection.displayAttribute],
        groups: this.ldapConnection.defaultGroups,
        username: loginDto.username,
        newUser: false,
      });
    }

    if (member && member.temporaryBlocked) {
      if (
        member.lastInvalidLoginAttemptDate &&
        new Date().getTime() - member.lastInvalidLoginAttemptDate.getTime() >=
          Number(
            process.env.BLOCK_USER_AFTER_INVALID_PASS_TIMEOUT_SECONDS ?? 900,
          ) *
            1000
      ) {
        member.temporaryBlocked = false;
      }
    }

    if (member && member.blocked !== true && member.temporaryBlocked !== true) {
      if (!validLdapAuth && member.type === 'ldap') {
        await this.temporaryBlockUser(member);
        throw new HttpException(
          'Invalid username or password',
          HttpStatus.UNAUTHORIZED,
        );
      }

      let passwordValid = true;

      if (!validLdapAuth) {
        const checked = await verifyPassword(
          loginDto.password,
          member.password,
        );
        passwordValid = checked.valid;

        // Made with other parameters: replaced, now that it is known
        if (checked.outdated) {
          await this.rehash(member, loginDto.password);
        }
      }

      if (!passwordValid) {
        await this.temporaryBlockUser(member);
        throw new HttpException(
          'Invalid username or password',
          HttpStatus.UNAUTHORIZED,
        );
      }

      if (member.invalidLoginAttempts > 0) {
        member.invalidLoginAttempts = 0;
        await this.memberModel.updateOne({ _id: member._id }, member);
      }

      if (issueToken === false) {
        return member;
      }

      const token = await this.accessTokenService.createAccessToken(
        tokenTtl(),
        member.id,
      );

      const output: any = {
        ttl: tokenTtl(),
        userId: member.id,
        id: token,
      };

      if (include === 'user') {
        output.user = {
          username: member.username,
          groups: member.groups,
          newUser: member.newUser,
          type: member.type,
          display: member.display,
          blocked: member.blocked ? member.blocked : false,
        };
      }

      return output;
    } else {
      // Unknown or blocked user: the same answer, after the same work as a
      // check, so that neither the answer nor the time tells whether the
      // username exists or is blocked. Only the server log says why.
      if (member?.blocked || member?.temporaryBlocked) {
        this.logger.warn(
          `Login refused: member ${member.id} is ${
            member.blocked ? 'blocked' : 'temporarily blocked'
          }`,
        );
      }
      if (!validLdapAuth) {
        await dummyVerification(loginDto.password);
      }

      throw new HttpException(
        'Invalid username or password',
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  /**
   * Replaces the hash of a password made with other parameters. Only the hash
   * changes, if the password is still the same.
   */
  private async rehash(member: MemberDocument, password: string) {
    try {
      const hash = await hashPassword(password);
      await this.memberModel.updateOne(
        { _id: member._id, password: member.password },
        { $set: { password: hash } },
      );
      member.password = hash;
    } catch (e) {
      this.logger.error(
        `Cannot update the password hash of ${member.username}: ${messageForLog(e)}`,
      );
    }
  }

  /**
   * Temporarily blocks a user if their invalid login attempts to exceed a threshold.
   * Updates the user's login attempt data and status in the database.
   *
   * @param {Member} member - The member object containing user details and login attempt data.
   * @return {Promise<boolean>} Returns a promise that resolves to `true` if the user is already temporarily blocked, or `false` otherwise.
   */
  private async temporaryBlockUser(member: MemberDocument) {
    const BLOCK_USER_AFTER_INVALID_PASS =
      process.env.BLOCK_USER_AFTER_INVALID_PASS ?? 'true';
    const BLOCK_USER_AFTER_INVALID_PASS_ATTEMPTS_COUNT =
      process.env.BLOCK_USER_AFTER_INVALID_PASS_ATTEMPTS_COUNT ?? 3;

    if (BLOCK_USER_AFTER_INVALID_PASS !== 'true') {
      return;
    }

    if (!member) {
      return false;
    }

    if (member?.temporaryBlocked) {
      return true;
    }

    if (
      member.invalidLoginAttempts >=
      Number(BLOCK_USER_AFTER_INVALID_PASS_ATTEMPTS_COUNT)
    ) {
      member.invalidLoginAttempts++;
      member.temporaryBlocked = true;
    } else {
      member.invalidLoginAttempts = member.invalidLoginAttempts
        ? member.invalidLoginAttempts + 1
        : 1;
    }

    member.lastInvalidLoginAttemptDate = new Date();

    await member.save();
    return false;
  }

  /**
   * Deletes a user from the database by their user ID. (FOR TESTING ONLY)
   *
   * @param {string} userId - The unique identifier of the user to be deleted.
   * @return {Promise<void>} A promise that resolves when the user is successfully deleted.
   */
  async deleteUser(userId: string) {
    await this.memberModel.findOneAndDelete({
      _id: new Types.ObjectId(userId),
    });
    // Their pinned and recent paths (module path-preferences)
    await this.memberModel.db
      .collection('pathPreference')
      .deleteOne({ member: new Types.ObjectId(userId) });
  }
}
