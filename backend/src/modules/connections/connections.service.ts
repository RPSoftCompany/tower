import {
  BadRequestException,
  forwardRef,
  HttpException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  CreateAWSConnectionDto,
  CreateAzureConnectionDto,
  CreateKubernetesConnectionDto,
  CreateLDAPConnectionDto,
  CreateSCPConnectionDto,
  CreateVaultConnectionDto,
} from './dto/create-connection.dto';
import { Statement } from '../../helpers/clauses';
import { CONTRACTS, filterTranslator } from '../../helpers/filterTranslator';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ProjectionType, Types } from 'mongoose';
import { Connection, ConnectionDocument } from './connections.schema';
import { LDAP } from './ldapConnection.schema';
import { SCP } from './ScpConnection.schema';
import { Vault } from './VaultConnection.schema';
import sftp from 'ssh2-sftp-client';
import axios from 'axios';
import { authenticate } from 'ldap-authentication';
import {
  assertReadable,
  decryptEffectiveConfigurationPasswords,
  decryptCredential,
  decryptVaultToken,
  connectionTarget,
  UNREADABLE_SECRET,
  UnreadableSecretError,
} from '../../crypto/secrets';
import {
  RestConfiguration,
  RestConfigurationDocument,
} from '../rest-configurations/rest-configurations.schema';
import { createHash } from 'crypto';
import { Readable } from 'stream';
import { Configuration } from '../configurations/configuration.schema';
import { copyOfConfiguration, V1Service } from '../v1/v1.service';
import {
  BaseConfiguration,
  BaseConfigurationDocument,
} from '../base-configurations/base-configurations.schema';
import { AWSConnection } from './AWSConnection.schema';
import {
  awsClientConfig,
  awsClientOf,
  forgetAwsClient,
} from './awsCredentials';
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import { AzureConnection } from './AzureConnection.schema';
import { ClientSecretCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';
import { KubernetesConnection } from './KubernetesConnection.schema';
import {
  applySecret,
  mergeVaultTokens,
  publicConnection,
  SECRET_FIELDS,
  secretsOfNew,
  withoutSecrets,
} from './credentials';
import {
  configurationBasesOf,
  DeliveryIntegration,
  DeliveryOperation,
  DeliveryPlan,
  DeliveryResult,
  deliveryErrorOf,
  destinationKeyOf,
  isAmbiguousError,
  KUBERNETES_TIMEOUT_MS,
  kubernetesNamespaceError,
  kubernetesSecretName,
  kubernetesSecretsUrl,
  matchesDefinition,
} from './delivery';
import {
  allowsSecret,
  isSameVaultSecret,
  isSecretType,
  parseSecretReference,
  prefixesOf,
  secretNotAllowed,
  vaultSecretUrl,
  VaultReference,
} from './secretScopes';
import {
  awsFailureOf,
  azureFailureOf,
  endedBy,
  SecretFailure,
  SecretReadError,
  vaultFailureOf,
} from './secretProviders';
import { secretsTimeout } from '../../helpers/settings';

// Fields of each connection, other than credentials, that a request changes
const UPDATABLE_FIELDS: Record<string, string[]> = {
  LDAP: [
    'enabled',
    'bindDN',
    'defaultGroups',
    'url',
    'displayAttribute',
    'usernameAttribute',
    'searchBase',
  ],
  Vault: ['enabled', 'url', 'useGlobalToken', 'globalTokenPrefixes'],
  SCP: ['enabled', 'authType', 'username', 'host', 'port', 'hostKey'],
  AWSConnection: [
    'enabled',
    'region',
    'authType',
    'accessKeyId',
    'roleArn',
    'webIdentityTokenFile',
    'roleSessionName',
  ],
  AzureConnection: ['enabled', 'tenantId', 'clientId', 'vaultName', 'url'],
  KubernetesConnection: ['enabled', 'url', 'namespace'],
};

// Connections with definitions matched against configurations
const ITEM_SYSTEMS = [
  SCP.name,
  AWSConnection.name,
  AzureConnection.name,
  KubernetesConnection.name,
];

// Reads of secrets still open when Tower stops: less than the 10 seconds after
// which Docker kills a container
const STOPPING_LIMIT_MS = 3000;

// Worst first: which one is reported when several Vault tokens fail
const FAILURES: SecretFailure[] = [
  'timeout',
  'unavailable',
  'denied',
  'missing',
];

const plainOf = (doc: any) =>
  typeof doc?.toObject === 'function' ? doc.toObject() : { ...doc };

@Injectable()
export class ConnectionsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ConnectionsService.name);
  // Reads of secrets in progress, and when they have to end if Tower stops
  private readonly openReads = new Set<AbortController>();
  private stopAt?: number;

  constructor(
    @InjectModel(Connection.name)
    private connectionModel: Model<ConnectionDocument>,
    @InjectModel(RestConfiguration.name)
    private restModel: Model<RestConfigurationDocument>,
    @InjectModel(BaseConfiguration.name)
    private baseConfigurationModel: Model<BaseConfigurationDocument>,
    @Inject(forwardRef(() => V1Service)) private readonly v1Service: V1Service,
  ) {}

  /**
   * Lifecycle method that is executed when the module is initialized.
   * This method performs checks to ensure the existence and connectivity of LDAP and Vault services.
   * Logs a debug message once the checks are completed.
   *
   * @return {Promise<void>} A promise that resolves once the initialization checks are complete.
   */
  async onModuleInit() {
    await this.checkIfLDAPExists();
    await this.checkIfVaultExists();

    this.logger.debug('Connections check finished');
  }

  /**
   * Checks if an LDAP connection exists in the system. If no LDAP connection is found,
   * creates a default LDAP configuration with predefined properties and stores it.
   *
   * @return {Promise<void>} A promise that resolves when the check and possible creation of the LDAP configuration are complete.
   */
  async checkIfLDAPExists() {
    const connection = await this.connectionModel.findOne({
      system: LDAP.name,
    });

    if (!connection) {
      const newLDAP: LDAP = {
        system: LDAP.name,
        bindDN: '',
        bindCredentials: '',
        defaultGroups: [],
        enabled: false,
        url: '',
        displayAttribute: '',
        usernameAttribute: '',
        searchBase: '',
      };
      await this.connectionModel.create(newLDAP);
    }
  }

  /**
   * Checks if a vault exists in the database and creates a new vault entry if it does not exist.
   *
   * @return {Promise<void>} Resolves when the operation is completed, either by confirming the vault exists
   *                         or creating a new vault entry.
   */
  async checkIfVaultExists() {
    const connection = await this.connectionModel.findOne({
      system: Vault.name,
    });

    if (!connection) {
      const newVault: Vault = {
        system: 'Vault',
        enabled: false,
        url: '',
        globalToken: '',
        tokens: [],
        useGlobalToken: false,
      };

      await this.connectionModel.create(newVault);
    }
  }

  /**
   * Creates a connection, or changes one: only the fields given are changed.
   * Credentials are write-only, see credentials.ts.
   */
  async upsert(
    createConnectionDto:
      | CreateLDAPConnectionDto
      | CreateSCPConnectionDto
      | CreateVaultConnectionDto
      | CreateAWSConnectionDto
      | CreateAzureConnectionDto
      | CreateKubernetesConnectionDto,
  ) {
    const values: any = createConnectionDto ?? {};
    const fields = UPDATABLE_FIELDS[values.system];

    if (!fields) {
      throw new BadRequestException(
        values._id ? 'Invalid system name' : 'Invalid connection details',
      );
    }

    if (values.system === KubernetesConnection.name) {
      const namespaceError = kubernetesNamespaceError(values.namespace);
      if (namespaceError && (!values._id || values.namespace !== undefined)) {
        throw new BadRequestException(namespaceError);
      }
    }

    if (!values._id) {
      // LDAP and Vault exist always, they are only changed
      if ([LDAP.name, Vault.name].includes(values.system)) {
        throw new BadRequestException('Invalid connection details');
      }

      this.normalizePrefixes(values);
      return publicConnection(
        await this.connectionModel.create(secretsOfNew(values)),
      );
    }

    // There is one LDAP and one Vault connection, the others are found by id
    const existingConnection: any = [LDAP.name, Vault.name].includes(
      values.system,
    )
      ? await this.connectionModel.findOne({ system: values.system })
      : await this.connectionModel.findById(values._id);

    if (!existingConnection || existingConnection.system !== values.system) {
      throw new BadRequestException('Invalid system id');
    }

    this.normalizePrefixes(values);
    // Credentials are bound to where the connection sends them
    const target = JSON.stringify(connectionTarget(existingConnection));
    this.assignProvided(existingConnection, values, fields);
    const moved =
      JSON.stringify(connectionTarget(existingConnection)) !== target;

    // An empty list is not saved, a connection keeps at least one rule
    if (
      ITEM_SYSTEMS.includes(values.system) &&
      Array.isArray(values.items) &&
      values.items.length > 0
    ) {
      existingConnection.set('items', values.items);
    }

    for (const field of SECRET_FIELDS[values.system]) {
      applySecret(existingConnection, values, field, moved);
    }

    if (values.system === Vault.name) {
      if (values.tokens !== undefined) {
        existingConnection.set(
          'tokens',
          mergeVaultTokens(
            existingConnection,
            existingConnection.tokens,
            values.tokens,
            moved,
          ),
        );
      } else if (moved && existingConnection.tokens?.some((el) => el.token)) {
        throw new BadRequestException(
          'The Vault tokens are bound to the server they were saved for: enter them again',
        );
      }
    }

    if (
      values.system === SCP.name &&
      (existingConnection.isModified('host') ||
        existingConnection.isModified('port')) &&
      !existingConnection.isModified('hostKey')
    ) {
      // It belonged to a different server
      existingConnection.set('hostKey', '');
    }

    return publicConnection(await existingConnection.save());
  }

  /**
   * Prefixes of secrets, as saved: the Vault shared token's, and those of
   * each AWS and Azure rule (__prefixes__, left out when there are none).
   * Vault tokens are normalized with mergeVaultTokens.
   */
  private normalizePrefixes(values: any) {
    if (values.system === Vault.name && 'globalTokenPrefixes' in values) {
      values.globalTokenPrefixes =
        prefixesOf(
          'Vault',
          values.globalTokenPrefixes,
          'globalTokenPrefixes',
        ) ?? [];
    }

    if (
      [AWSConnection.name, AzureConnection.name].includes(values.system) &&
      Array.isArray(values.items)
    ) {
      const type =
        values.system === AWSConnection.name ? 'AWS SM' : 'AZURE keyVault';
      values.items = values.items.map((item: any) => {
        const prefixes = prefixesOf(type, item?.__prefixes__, '__prefixes__');
        const rest = { ...item };
        delete rest.__prefixes__;
        return prefixes?.length ? { ...rest, __prefixes__: prefixes } : rest;
      });
    }
  }

  private assignProvided(connection: any, values: any, fields: string[]) {
    for (const field of fields) {
      if (values[field] !== undefined) {
        connection.set(field, values[field]);
      }
    }
  }

  /**
   * Searches for connections based on the given filter criteria and returns a list of connections.
   *
   * @param {Statement} [filter] - Optional filter criteria used to query and refine the retrieved connections.
   * @return {Promise<Array<Connection | LDAP | SCP | Vault>>} A promise that resolves to an array containing the resulting connections.
   */
  /**
   * Connections without their credentials.
   */
  async find(filter?: Statement): Promise<Array<any>> {
    const newFilter = filterTranslator(filter, CONTRACTS.connection);
    const projected = Object.keys(newFilter.fields ?? {}).length > 0;

    const connections = await this.connectionModel.find(
      newFilter.where,
      newFilter.fields as ProjectionType<any>,
      {
        sort: newFilter.order,
        limit: newFilter.limit,
        skip: newFilter.skip,
      },
    );

    return connections.map((el) => publicConnection(el, projected));
  }

  /**
   * Fetches a single record based on the provided identifier.
   *
   * @param {string} id - The unique identifier of the record to find.
   * @return {Promise<Object>} A promise that resolves to the found record if it exists,
   * or an empty object if no matching record is found.
   */
  async findOne(id: string) {
    const connection = await this.connectionModel.find({
      _id: new Types.ObjectId(id),
    });

    if (connection.length > 0) {
      return publicConnection(connection[0]);
    }

    return {};
  }

  /**
   * Removes a connection from the database based on the provided ID.
   *
   * @param {string} id - The unique identifier of the connection to be removed.
   * @return {Promise<void>} A promise that resolves when the operation is complete.
   * @throws {BadRequestException} If the connection system type is not deletable.
   */
  async remove(id: string) {
    const connection = await this.connectionModel.find({
      _id: new Types.ObjectId(id),
    });

    if (connection.length > 0) {
      if (
        ![
          SCP.name,
          AWSConnection.name,
          AzureConnection.name,
          KubernetesConnection.name,
        ].includes((connection[0] as any).system)
      ) {
        throw new BadRequestException("Can't delete this connection");
      }

      await this.connectionModel.findByIdAndDelete(id);
    }
  }

  /**
   * Tests the connection for a given connection type and corresponding connection details.
   *
   * @param {string} type - The type of connection to test. It should be one of the following: 'LDAP', '*/
  /**
   * Tests a connection, which may not be saved yet. With the _id of a saved
   * connection of the same type, the credentials left out are the saved ones:
   * the browser never has them. Nothing is saved, the credentials are not in
   * the answer or in its errors.
   */
  async testConnection(type: string, body?: any) {
    if (!SECRET_FIELDS[type]) {
      throw new BadRequestException('Invalid connection type');
    }
    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Connection not provided');
    }

    const connection = { ...body };
    if (body._id) {
      const [stored]: any[] = Types.ObjectId.isValid(`${body._id}`)
        ? await this.connectionModel.find({
            _id: new Types.ObjectId(`${body._id}`),
          })
        : [];

      if (!stored || stored.system !== type) {
        throw new BadRequestException('Invalid system id');
      }

      // A saved credential decrypts only for the server or account it was
      // saved for: it is never sent anywhere else
      for (const field of SECRET_FIELDS[type]) {
        if (connection[field] === undefined && stored[field]) {
          try {
            connection[field] = decryptCredential(
              {
                ...connection,
                _id: stored._id,
                system: type,
                [field]: stored[field],
              },
              field,
            );
          } catch (e) {
            if (e instanceof UnreadableSecretError) {
              throw new BadRequestException(
                `${field} is bound to the server or account it was saved for: enter it again to test another one`,
              );
            }
            throw e;
          }
        }
      }

      // The saved server, only if it is the one tested
      if (
        type === SCP.name &&
        connection.hostKey === undefined &&
        connection.host === stored.host &&
        Number(connection.port ?? 22) === Number(stored.port ?? 22)
      ) {
        connection.hostKey = stored.hostKey;
      }
    }

    const secrets = SECRET_FIELDS[type].map((field) => connection[field]);
    try {
      await this.testWith(type, connection);
    } catch (e) {
      if (e instanceof HttpException) {
        throw new HttpException(
          withoutSecrets(e.message, secrets),
          e.getStatus(),
        );
      }
      throw new ServiceUnavailableException(
        withoutSecrets(e?.message, secrets),
      );
    }
  }

  private async testWith(
    type: string,
    body?:
      | LDAP
      | Vault
      | SCP
      | AWSConnection
      | AzureConnection
      | KubernetesConnection,
  ) {
    if (type === SCP.name) {
      //====================================================
      // SCP
      //====================================================
      let scpConnection: SCP;
      if (body) {
        scpConnection = body as SCP;
      } else {
        throw new BadRequestException('Connection not provided');
      }

      const sftpConnection = new sftp();

      try {
        await this.connectSftp(sftpConnection, scpConnection);
      } catch (e) {
        throw new ServiceUnavailableException(e.message);
      } finally {
        await sftpConnection.end().catch(() => undefined);
      }
    } else if (type === Vault.name) {
      let vaultConnection: Vault;
      if (body) {
        vaultConnection = body as Vault;
      } else {
        throw new BadRequestException('Connection not provided');
      }

      try {
        const response = await this.withSecretsLimit((signal) =>
          endedBy(signal, () => axios.get(vaultConnection.url, { signal })),
        );
        if (response.status === 200) {
          return;
        }
      } catch (e) {
        throw new ServiceUnavailableException(e.message);
      }
    } else if (type === LDAP.name) {
      let ldapConnection: LDAP;
      if (body) {
        ldapConnection = body as LDAP;
      } else {
        throw new BadRequestException('Connection not provided');
      }

      try {
        await authenticate({
          ldapOpts: { url: ldapConnection.url },
          userDn: ldapConnection.bindDN,
          userPassword: ldapConnection.bindCredentials,
        });
      } catch (e) {
        throw new ServiceUnavailableException(e.message);
      }
    } else if (type === AWSConnection.name) {
      let awsConnection: AWSConnection;
      if (body) {
        awsConnection = body as AWSConnection;
      } else {
        throw new BadRequestException('Connection not provided');
      }

      // Not cached: the settings tested may never be saved
      const client = new SecretsManagerClient(awsClientConfig(awsConnection));

      try {
        // Try random secret ID
        const command = new GetSecretValueCommand({
          SecretId: `${(Math.random() * 1e32).toString(36)}`,
          VersionStage: 'AWSCURRENT',
        });

        await this.withSecretsLimit((signal) =>
          endedBy(signal, () => client.send(command, { abortSignal: signal })),
        );
      } catch (e) {
        if (e.message !== "Secrets Manager can't find the specified secret.") {
          throw new ServiceUnavailableException(e.message);
        }
      }
    } else if (type === AzureConnection.name) {
      let connection: AzureConnection;
      if (body) {
        connection = body as AzureConnection;
      } else {
        throw new BadRequestException('Connection not provided');
      }

      try {
        const credentials = new ClientSecretCredential(
          connection.tenantId,
          connection.clientId,
          connection.clientSecret,
        );

        const url = connection.url;

        const client = new SecretClient(url, credentials);

        // Try random secret
        await this.withSecretsLimit((signal) =>
          endedBy(signal, () =>
            client.getSecret(`${(Math.random() * 1e32).toString(36)}`, {
              abortSignal: signal,
            }),
          ),
        );
      } catch (e) {
        if (e.details?.error?.code !== 'SecretNotFound') {
          throw new ServiceUnavailableException(e.message);
        }
      }
    } else if (type === KubernetesConnection.name) {
      let connection: KubernetesConnection;
      if (body) {
        connection = body as KubernetesConnection;
      } else {
        throw new BadRequestException('Connection not provided');
      }

      const namespaceError = kubernetesNamespaceError(connection.namespace);
      if (namespaceError) {
        throw new BadRequestException(namespaceError);
      }

      try {
        await axios.get(
          kubernetesSecretsUrl(connection.url, connection.namespace),
          {
            headers: {
              Authorization: `Bearer ${connection.token}`,
            },
            timeout: KUBERNETES_TIMEOUT_MS,
          },
        );
      } catch (e) {
        throw new ServiceUnavailableException(e.message);
      }
    }
  }

  /**
   * Called first when Tower stops: a provider that does not answer must not
   * keep requests, and so Tower, open
   */
  onModuleDestroy() {
    this.stopAt = Date.now() + STOPPING_LIMIT_MS;
    setTimeout(() => {
      for (const read of this.openReads) {
        read.abort();
      }
    }, STOPPING_LIMIT_MS).unref();
  }

  /**
   * Runs reads of secrets with one limit for all of them (SECRETS_TIMEOUT).
   * They end when it is over, and when one of them fails.
   */
  async withSecretsLimit<T>(
    read: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const controller = new AbortController();
    const limit = Math.min(
      secretsTimeout() * 1000,
      this.stopAt === undefined ? Infinity : this.stopAt - Date.now(),
    );
    const timer = setTimeout(() => controller.abort(), Math.max(limit, 0));
    this.openReads.add(controller);
    try {
      return await read(controller.signal);
    } catch (e) {
      if (e instanceof SecretReadError) {
        this.logger.error(
          `Secrets not read: ${e.provider}, connection ${e.connectionId}: ${e.failure}`,
        );
      }
      throw e;
    } finally {
      clearTimeout(timer);
      this.openReads.delete(controller);
      controller.abort();
    }
  }

  /**
   * The connection to Vault: there is one.
   */
  async getVaultConnection(): Promise<Vault | null> {
    return this.connectionModel.findOne({ system: Vault.name });
  }

  /**
   * Retrieves a variable from a Vault system based on the provided configuration and variable name.
   *
   * @param {Vault} connection The connection to Vault (getVaultConnection).
   * @param {any} configurationBases An object representing configuration bases and their associated values.
   * @param {unknown} value The value of the variable: the path of the secret and the name of the value in it.
   * @param {string} variable The name of the variable, for errors.
   * @param {AbortSignal} signal Ends the read (withSecretsLimit).
   * @return {Promise<any>} The value of the requested Vault variable, or an empty string if Vault is disabled or has no token for the configuration.
   * @throws {SecretReadError} If no token reads the value.
   */
  async getVaultVariable(
    connection: Vault | null,
    configurationBases: any,
    value: unknown,
    variable: string | undefined,
    signal: AbortSignal,
  ) {
    const credentials = this.vaultCredentials(connection, configurationBases);
    if (credentials.length === 0) {
      return '';
    }

    const secret = parseSecretReference(
      'Vault',
      value,
      variable,
    ) as VaultReference;
    const allowed = credentials.filter((el) =>
      allowsSecret(el.prefixes, secret),
    );
    if (allowed.length === 0) {
      throw secretNotAllowed(variable, secret);
    }

    const failures: SecretFailure[] = [];
    for (const credential of allowed) {
      const token = credential.token();
      try {
        const found = await endedBy(signal, () =>
          this.requestVault(token, connection.url, secret, signal),
        );
        if (found !== undefined) {
          return found;
        }
        failures.push('missing');
      } catch (e) {
        failures.push(vaultFailureOf(e));
      }
    }

    throw new SecretReadError(
      'Vault',
      FAILURES.find((el) => failures.includes(el)),
      `${(connection as any)._id}`,
      variable,
    );
  }

  /**
   * The Vault tokens a configuration may use, in the order they are tried:
   * the shared token, or the tokens of its base values.
   */
  private vaultCredentials(
    connection: Vault | null,
    configurationBases: Record<string, unknown>,
  ): Array<{ token: () => string; prefixes?: string[] }> {
    if (!connection?.enabled) {
      return [];
    }

    if (connection.useGlobalToken) {
      return connection.globalToken
        ? [
            {
              token: () => decryptCredential(connection, 'globalToken'),
              prefixes: connection.globalTokenPrefixes,
            },
          ]
        : [];
    }

    const result = [];
    for (const key in configurationBases) {
      const found = (connection.tokens ?? []).find(
        (el) => el.base === key && el.name === configurationBases[key],
      );
      if (found?.token) {
        result.push({
          token: () => decryptVaultToken(connection, found),
          prefixes: found.prefixes,
        });
      }
    }

    return result;
  }

  /**
   * The rule of AWS or Azure that resolves secrets of a configuration: the
   * first matching rule of the first enabled connection.
   */
  private secretRuleOf(
    connections: Array<any>,
    configurationBases: Record<string, string | null>,
  ) {
    for (const connection of connections) {
      if (connection.enabled === false) {
        continue;
      }

      const item = (connection.items ?? []).find((el: any) =>
        matchesDefinition(el, configurationBases),
      );
      if (item) {
        return { connection, item };
      }
    }

    return null;
  }

  /**
   * Refuses variables of a configuration, including the constants it
   * inherits, that refer to secrets outside the prefixes of the credential
   * that would read them. Nothing is read from Vault, AWS or Azure.
   */
  async checkSecretReferences(
    userRoles: string[],
    allBases: BaseConfiguration[],
    configuration: any,
  ) {
    const effective = await this.v1Service.incorporateConstantVariables(
      userRoles,
      allBases,
      copyOfConfiguration(configuration),
    );

    this.checkReferenceFormat(effective.variables);
    await this.checkReferences(allBases, configuration, effective.variables);
  }

  /**
   * Refuses references that are not valid, also where no credential would
   * read them now: one may be added later.
   */
  private checkReferenceFormat(variables: Array<any>) {
    for (const variable of variables ?? []) {
      if (isSecretType(variable.type)) {
        parseSecretReference(variable.type, variable.value, variable.name);
      }
    }
  }

  /**
   * Refuses constant variables that would bring, to configurations they apply
   * to, references to secrets outside the prefixes of their credentials.
   */
  async checkConstantSecretReferences(
    allBases: BaseConfiguration[],
    constants: Array<any>,
    configurations: Array<any>,
  ) {
    this.checkReferenceFormat(constants);
    for (const configuration of configurations) {
      const own = new Set(
        (configuration.variables ?? []).map((el: any) => el.name),
      );
      const applied = constants.filter(
        (el) => el.forced || (el.addIfAbsent && !own.has(el.name)),
      );
      await this.checkReferences(allBases, configuration, applied);
    }
  }

  /**
   * Refuses references that a credential would read and that are not valid,
   * or outside its prefixes. Also called before the secrets of a
   * configuration are read, so that a refused one stops all of them.
   */
  async checkReferences(
    allBases: BaseConfiguration[],
    configuration: any,
    variables: Array<any>,
  ) {
    const secrets = (variables ?? []).filter((el) => isSecretType(el.type));
    if (secrets.length === 0) {
      return;
    }

    const bases = configurationBasesOf(allBases, configuration);
    const vaultBases = Object.fromEntries(
      Object.entries(bases).filter(([, value]) => value),
    );
    const vault = await this.getVaultConnection();
    const aws = this.secretRuleOf(await this.getAWSConnections(), bases);
    const azure = this.secretRuleOf(await this.getAzureConnections(), bases);

    for (const variable of secrets) {
      let scopes: unknown[];
      if (variable.type === 'Vault') {
        scopes = this.vaultCredentials(vault as any, vaultBases).map(
          (el) => el.prefixes,
        );
      } else {
        const rule = variable.type === 'AWS SM' ? aws : azure;
        scopes = rule ? [rule.item.__prefixes__] : [];
      }

      // Nothing would read it: the variable is not resolved
      if (scopes.length === 0) {
        continue;
      }

      const secret = parseSecretReference(
        variable.type,
        variable.value,
        variable.name,
      );
      if (!scopes.some((el) => allowsSecret(el, secret))) {
        throw secretNotAllowed(variable.name, secret);
      }
    }
  }

  /**
   * Retrieves a list of AWS connection records from the database.
   *
   * @return {Promise<Array<Object>>} A promise resolving to an array of connection objects related to AWS.
   */
  async getAWSConnections() {
    return this.connectionModel.find({
      system: AWSConnection.name,
    });
  }

  /**
   * Retrieves a specific variable from AWS Secrets Manager based on the provided connections and configuration parameters.
   *
   * @param {AWSConnection[]} connections - Array of AWS connection configurations, including region, accessKeyId, and secretAccessKey.
   * @param {Object} configurationBases - Key-value pairs used to filter the connections and match specific configuration criteria.
   * @param {unknown} value - The value of the variable: the name or the ARN of the secret.
   * @param {string} variable - The name of the variable, for errors.
   * @param {AbortSignal} signal - Ends the read (withSecretsLimit).
   * @return {Promise<any>} Resolves to the secret value retrieved from AWS Secrets Manager, or null if no valid connection is found.
   * @throws {SecretReadError} If AWS does not return the secret.
   */
  async getAWSSMVariable(
    connections: AWSConnection[],
    configurationBases: any,
    value: unknown,
    variable: string | undefined,
    signal: AbortSignal,
  ) {
    for (const connection of connections) {
      // Only an explicit false: connections saved without the flag stay active
      if (connection.enabled === false) {
        continue;
      }

      for (const item of connection.items) {
        if (matchesDefinition(item, configurationBases)) {
          const secret = parseSecretReference('AWS SM', value, variable);
          if (!allowsSecret(item.__prefixes__, secret)) {
            throw secretNotAllowed(variable, secret);
          }

          const client = awsClientOf({
            ...plainOf(connection),
            secretAccessKey: decryptCredential(connection, 'secretAccessKey'),
          });

          try {
            const command = new GetSecretValueCommand({
              SecretId: secret.reference,
              VersionStage: 'AWSCURRENT',
            });

            return await endedBy(signal, () =>
              client.send(command, { abortSignal: signal }),
            );
          } catch (e) {
            const failure = awsFailureOf(e);
            if (failure === 'timeout') {
              forgetAwsClient(client);
            }
            throw new SecretReadError(
              'AWS Secrets Manager',
              failure,
              `${(connection as any)._id}`,
              variable,
            );
          }
        }
      }
    }

    return null;
  }

  /**
   * Retrieves a list of Azure connections from the database.
   *
   * @return {Promise<Array>} A promise that resolves to an array of Azure connection objects.
   */
  async getAzureConnections() {
    return this.connectionModel.find({
      system: AzureConnection.name,
    });
  }

  /**
   * Fetches a variable from Azure Key Vault based on the provided connections and configuration bases.
   *
   * @param {AzureConnection[]} connections - An array of AzureConnection objects containing connection details such as tenant ID, client ID, client secret, vault name, and URL.
   * @param {Object} configurationBases - A set of key-value pairs used to validate which connection item matches the desired configuration.
   * @param {unknown} value - The value of the variable: the name of the secret.
   * @param {string} variable - The name of the variable, for errors.
   * @param {AbortSignal} signal - Ends the read (withSecretsLimit).
   * @return {Promise<Secret>} A promise that resolves to the requested secret from Azure Key Vault or null if no valid connection is found.
   * @throws {SecretReadError} If Azure does not return the secret.
   */
  async getAzureKeyVaultVariable(
    connections: AzureConnection[],
    configurationBases: any,
    value: unknown,
    variable: string | undefined,
    signal: AbortSignal,
  ) {
    for (const connection of connections) {
      // Only an explicit false: connections saved without the flag stay active
      if (connection.enabled === false) {
        continue;
      }

      for (const item of connection.items) {
        if (matchesDefinition(item, configurationBases)) {
          const secret = parseSecretReference(
            'AZURE keyVault',
            value,
            variable,
          );
          if (!allowsSecret(item.__prefixes__, secret)) {
            throw secretNotAllowed(variable, secret);
          }

          const clientSecret = decryptCredential(connection, 'clientSecret');

          try {
            const credentials = new ClientSecretCredential(
              connection.tenantId,
              connection.clientId,
              clientSecret,
            );

            const url = connection.url;

            const client = new SecretClient(url, credentials);

            return await endedBy(signal, () =>
              client.getSecret(secret.reference, { abortSignal: signal }),
            );
          } catch (e) {
            throw new SecretReadError(
              'Azure Key Vault',
              azureFailureOf(e),
              `${(connection as any)._id}`,
              variable,
            );
          }
        }
      }
    }

    return null;
  }

  /**
   * The deliveries of a configuration: every definition of every SCP and
   * Kubernetes connection that matches it, in the order of the connections and
   * of their definitions. Nothing is sent yet.
   */
  async planDelivery(
    configuration: Configuration,
    allBases?: BaseConfiguration[],
  ): Promise<DeliveryPlan> {
    allBases ??= await this.baseConfigurationModel.find();
    const bases = configurationBasesOf(allBases, configuration);
    const operations: DeliveryOperation[] = [];

    const connections: any[] = await this.connectionModel.find({
      system: { $in: [SCP.name, KubernetesConnection.name] },
    });

    const identity = {
      configurationId: (configuration as any)?._id
        ? `${(configuration as any)._id}`
        : undefined,
      version: configuration?.version,
    };

    for (const connection of connections) {
      const kubernetes = connection.system === KubernetesConnection.name;
      const items: any[] = connection.items ?? [];

      items.forEach((item, index) => {
        if (!matchesDefinition(item, bases)) {
          return;
        }

        const result: DeliveryResult = {
          integration: kubernetes ? 'KubernetesConnection' : 'SCP',
          connectionId: `${connection._id}`,
          definition: index + 1,
          destination: '',
          ...identity,
          outcome: 'pending',
        };
        const operation: DeliveryOperation = { result, connection, item };

        if (kubernetes) {
          const secret = kubernetesSecretName(item, bases);
          const namespaceError = kubernetesNamespaceError(connection.namespace);
          result.destination = `${connection.namespace}/${secret.name ?? '?'}`;
          operation.secretName = secret.name;
          result.destinationKey = destinationKeyOf(
            result.integration,
            connection,
            item,
            secret.name,
          );
          if (namespaceError || secret.error) {
            result.outcome = 'failed';
            result.error = namespaceError ?? secret.error;
          }
        } else {
          result.destination = `${connection.host}:${connection.port ?? 22}:${item.path}`;
          result.destinationKey = destinationKeyOf(
            result.integration,
            connection,
            item,
          );
          if (!item.template?.id) {
            result.outcome = 'failed';
            result.error = 'The upload has no template';
          }
        }

        // Only an explicit false: connections saved without the flag stay active
        if (connection.enabled === false && result.outcome === 'pending') {
          result.outcome = 'skipped';
          result.error = 'The connection is disabled';
        }

        operations.push(operation);
      });
    }

    return { operations, allBases };
  }

  /**
   * A configuration with the constant variables the user can see merged in;
   * secrets are not resolved. What Hooks are called with.
   */
  async withConstants(
    userRoles: string[],
    allBases: any[],
    configuration: Configuration,
    decryptPasswords = false,
  ): Promise<Configuration> {
    const encryptedConfiguration = decryptPasswords
      ? copyOfConfiguration(configuration)
      : undefined;
    const effective = await this.v1Service.incorporateConstantVariables(
      userRoles,
      allBases,
      copyOfConfiguration(configuration),
      undefined,
      decryptPasswords,
    );
    if (decryptPasswords) {
      decryptEffectiveConfigurationPasswords(encryptedConfiguration, effective);
      assertReadable(effective.variables);
    }
    return effective;
  }

  /**
   * Runs the deliveries planned. The effective configuration, with constant
   * variables and secrets of Vault, AWS and Azure, is resolved once, for all
   * of them. A failed delivery does not stop the next ones.
   */
  async executeDelivery(
    plan: DeliveryPlan,
    userRoles: string[],
    configuration: Configuration,
  ): Promise<DeliveryResult[]> {
    const pending = plan.operations.filter(
      (el) => el.result.outcome === 'pending',
    );

    if (pending.length > 0) {
      let effective: Configuration;
      try {
        effective = await this.v1Service.incorporateAll(
          userRoles,
          plan.allBases,
          configuration,
        );
      } catch (e) {
        const unreadable = e instanceof UnreadableSecretError;
        const error = unreadable
          ? UNREADABLE_SECRET
          : `The configuration could not be resolved: ${deliveryErrorOf(e)}`;
        for (const operation of pending) {
          this.finish(operation, error, false, unreadable);
        }
      }

      if (effective) {
        // The order of each integration is kept; they do not wait for each other
        const run = async (integration: DeliveryIntegration) => {
          for (const operation of pending) {
            if (operation.result.integration !== integration) {
              continue;
            }

            try {
              if (integration === 'SCP') {
                await this.deliverSCP(operation, effective);
              } else {
                await this.deliverKubernetes(operation, effective);
              }
              this.finish(operation);
            } catch (e) {
              // A credential of the connection that cannot be decrypted
              const unreadable = e instanceof UnreadableSecretError;
              this.finish(
                operation,
                unreadable
                  ? UNREADABLE_SECRET
                  : deliveryErrorOf(e, operation.secrets ?? []),
                isAmbiguousError(e),
                unreadable,
              );
            }
          }
        };

        await Promise.all([run('SCP'), run('KubernetesConnection')]);
      }
    }

    return plan.operations.map((el) => el.result);
  }

  private finish(
    operation: DeliveryOperation,
    error?: string,
    ambiguous = false,
    // Nothing was sent: a secret could not be decrypted
    refused = false,
  ) {
    operation.result.outcome = error
      ? refused
        ? 'refused'
        : ambiguous
          ? 'unknown'
          : 'failed'
      : 'succeeded';
    operation.result.time = new Date().toISOString();
    if (error) {
      operation.result.error = error;
      this.logger.error(
        `Delivery ${operation.result.integration} ${operation.result.connectionId} #${operation.result.definition} ${operation.result.destination} ${operation.result.outcome}: ${error}`,
      );
    }
  }

  /**
   * Connects to an SCP server and checks its identity, if it is known.
   *
   * @return {Promise<string>} The fingerprint of the key of the server.
   */
  private async connectSftp(
    client: sftp,
    connection: Pick<SCP, 'host' | 'username' | 'password' | 'key'> &
      Partial<SCP>,
  ): Promise<string> {
    let fingerprint = '';

    try {
      await client.connect({
        port: Number(connection.port) || 22,
        host: connection.host,
        username: connection.username,
        ...(connection.authType === 'userpass'
          ? { password: connection.password }
          : { privateKey: connection.key }),
        readyTimeout: 3000,
        hostVerifier: (key: Buffer) => {
          const hash = createHash('sha256').update(key).digest('base64');
          fingerprint = `SHA256:${hash.replace(/=+$/, '')}`;

          return !connection.hostKey || connection.hostKey === fingerprint;
        },
      });
    } catch (e) {
      if (
        connection.hostKey &&
        fingerprint &&
        connection.hostKey !== fingerprint
      ) {
        throw new Error(
          `Identity of the server ${connection.host} is different than saved (${fingerprint})`,
        );
      }

      throw e;
    }

    return fingerprint;
  }

  async deliverSCP(operation: DeliveryOperation, effective: any) {
    const { connection, item } = operation;
    const template: RestConfiguration = await this.restModel.findById(
      item.template.id,
    );
    if (!template) {
      throw new Error('The template of the upload no longer exists');
    }

    const sftpConnection = new sftp();

    try {
      const password = decryptCredential(connection, 'password');
      const key = decryptCredential(connection, 'key');
      operation.secrets = [password, key].filter((el) => el);
      const hostKey = await this.connectSftp(sftpConnection, {
        ...plainOf(connection),
        password,
        key,
      });

      if (!connection.hostKey) {
        // Remember the server, so that nobody can pretend to be it later
        connection.hostKey = hostKey;
        await this.connectionModel.collection.updateOne(
          {
            _id: connection._id,
            hostKey: { $in: [null, ''] },
          } as any,
          { $set: { hostKey } },
        );
      }

      const rendered = await this.v1Service.renderConfiguration(
        effective,
        template,
      );

      const stream = new Readable();
      stream.push(rendered.template);
      stream.push(null);

      await sftpConnection.put(stream, item.path);
    } finally {
      await sftpConnection.end().catch(() => undefined);
    }
  }

  async deliverKubernetes(operation: DeliveryOperation, effective: any) {
    const { connection, item, secretName } = operation;
    const token = decryptCredential(connection, 'token');
    operation.secrets = [token].filter((el) => el);
    const headers = { Authorization: `Bearer ${token}` };
    const options = { headers, timeout: KUBERNETES_TIMEOUT_MS };

    let stringData: Record<string, string>;
    if (item.__mode__ === 'Full') {
      stringData = {};
      for (const variable of effective.variables) {
        stringData[variable.name] = `${variable.value}`;
      }
    } else {
      const template = await this.restModel.findOne({
        _id: item.__template__,
      });
      if (!template) {
        throw new Error('The template of the definition no longer exists');
      }

      let rendered: string;
      try {
        rendered = (
          await this.v1Service.renderConfiguration(effective, template)
        ).template;
      } catch (e) {
        throw new Error(`The template could not be rendered: ${e.message}`);
      }
      stringData = { [`${item.__variableName__}`]: rendered };
    }

    let isNew = false;
    try {
      await axios.get(
        kubernetesSecretsUrl(connection.url, connection.namespace, secretName),
        options,
      );
    } catch (e) {
      // Other errors as before: a token may update Secrets without reading them
      if (e.response?.status === 404) {
        isNew = true;
      }
    }

    const body = {
      apiVersion: 'v1',
      kind: 'Secret',
      metadata: {
        name: secretName,
        annotations: {
          'tower-update-timestamp': `${new Date().toISOString()}`,
        },
      },
      type: 'Opaque',
      stringData,
    };

    if (isNew) {
      await axios.post(
        kubernetesSecretsUrl(connection.url, connection.namespace),
        body,
        options,
      );
    } else if (item.__mode__ === 'Full') {
      // Replaces the data of the Secret
      await axios.put(
        kubernetesSecretsUrl(connection.url, connection.namespace, secretName),
        body,
        options,
      );
    } else {
      // Changes only the key
      await axios.patch(
        kubernetesSecretsUrl(connection.url, connection.namespace, secretName),
        body,
        {
          ...options,
          headers: {
            ...headers,
            'Content-Type': 'application/merge-patch+json',
          },
        },
      );
    }
  }

  /**
   * Reads a value of a secret from Vault, undefined when the secret does not
   * have it. Throws the error of axios when Vault does not return the secret.
   *
   * @param secret - Parsed and authorized: the only source of the path.
   */
  private async requestVault(
    token: string,
    server: string,
    secret: VaultReference,
    signal: AbortSignal,
  ): Promise<any> {
    const url = vaultSecretUrl(server, secret);
    if (!url) {
      throw new Error('The address of Vault is not valid');
    }

    let vaultResponse = null;
    let refused: string | undefined;
    try {
      vaultResponse = await axios({
        url,
        method: 'GET',
        headers: {
          'X-Vault-Token': token,
        },
        signal,
        maxRedirects: 3,
        beforeRedirect: (options: Record<string, any>) => {
          if (!isSameVaultSecret(url, options.href, secret)) {
            refused = `${options.protocol}//${options.host}`;
            throw new Error('Vault redirects to another secret or server');
          }
        },
      });
    } catch (e) {
      // Addresses only: the path can be confidential, the token is
      if (refused) {
        this.logger.warn(
          `Vault at ${new URL(url).origin} redirected to ${refused}, another secret or server: not followed, and the token was not sent`,
        );
      }
      throw e;
    }

    const data = vaultResponse.data?.data?.data;
    if (
      data &&
      typeof data === 'object' &&
      Object.prototype.hasOwnProperty.call(data, secret.key)
    ) {
      return data[secret.key] ?? '';
    }

    return undefined;
  }
}
