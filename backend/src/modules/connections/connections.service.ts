import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  Logger,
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
import { filterTranslator } from '../../helpers/filterTranslator';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ProjectionType, Types } from 'mongoose';
import { Connection, ConnectionDocument } from './connections.schema';
import { LDAP, LDAPConnectionDocument } from './ldapConnection.schema';
import { SCP } from './ScpConnection.schema';
import { Vault, VaultConnectionDocument } from './VaultConnection.schema';
import sftp from 'ssh2-sftp-client';
import axios from 'axios';
import { authenticate } from 'ldap-authentication';
import {
  decryptIfEncrypted,
  decryptPassword,
} from '../../helpers/encryptionHelper';
import {
  RestConfiguration,
  RestConfigurationDocument,
} from '../rest-configurations/rest-configurations.schema';
import { createHash } from 'crypto';
import { Readable } from 'stream';
import { Configuration } from '../configurations/configuration.schema';
import { V1Service } from '../v1/v1.service';
import {
  BaseConfiguration,
  BaseConfigurationDocument,
} from '../base-configurations/base-configurations.schema';
import { AWSConnection } from './AWSConnection.schema';
import { awsClientConfig, awsClientOf } from './awsCredentials';
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';
import { AzureConnection } from './AzureConnection.schema';
import { ClientSecretCredential } from '@azure/identity';
import { SecretClient } from '@azure/keyvault-secrets';
import { KubernetesConnection } from './KubernetesConnection.schema';
import { isEmpty } from 'lodash';
import { Audit } from '../audits/audits.schema';
import {
  configurationBasesOf,
  DeliveryIntegration,
  DeliveryOperation,
  DeliveryPlan,
  DeliveryResult,
  DeliveryTrigger,
  deliveryErrorOf,
  KUBERNETES_TIMEOUT_MS,
  kubernetesNamespaceError,
  kubernetesSecretName,
  kubernetesSecretsUrl,
  matchesKubernetesDefinition,
  matchesScpUpload,
} from './delivery';

@Injectable()
export class ConnectionsService implements OnModuleInit {
  private readonly logger = new Logger(ConnectionsService.name);

  constructor(
    @InjectModel(Connection.name)
    private connectionModel: Model<ConnectionDocument>,
    @InjectModel(RestConfiguration.name)
    private restModel: Model<RestConfigurationDocument>,
    @InjectModel(BaseConfiguration.name)
    private baseConfigurationModel: Model<BaseConfigurationDocument>,
    @InjectModel(Audit.name)
    private auditModel: Model<any>,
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
   * Handles the upsert operation for various types of system connections. This method updates an existing
   * connection if an ID is provided or creates a new connection if no ID is specified. It supports
   * connections for LDAP, Vault, SCP, AWS, Azure, and Kubernetes systems.
   *
   * @param {CreateLDAPConnectionDto | CreateSCPConnectionDto | CreateVaultConnectionDto | CreateAWSConnectionDto | CreateAzureConnectionDto | CreateKubernetesConnectionDto} createConnectionDto
   * Object containing the necessary details to either create or update a connection. The type of connection is determined by the provided system property.
   * @return {Promise<LDAPConnectionDocument | VaultConnectionDocument | SCPConnectionDocument | AWSConnectionDocument | AzureConnectionDocument | KubernetesConnectionDocument>}
   * Returns a Promise resolving to the saved or updated connection document for the respective system. Throws an exception if the system name or details are invalid.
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
    if (!!createConnectionDto._id) {
      if (createConnectionDto.system === 'LDAP') {
        const ldapConnection = createConnectionDto as CreateLDAPConnectionDto;

        const existingConnection: LDAPConnectionDocument =
          await this.connectionModel.findOne({
            system: LDAP.name,
          });

        this.assignProvided(existingConnection, ldapConnection, [
          'enabled',
          'bindCredentials',
          'bindDN',
          'defaultGroups',
          'url',
          'displayAttribute',
          'usernameAttribute',
          'searchBase',
        ]);

        return await existingConnection.save();
      } else if (createConnectionDto.system === Vault.name) {
        const VaultConnection = createConnectionDto as CreateVaultConnectionDto;

        const existingConnection: VaultConnectionDocument =
          await this.connectionModel.findOne({
            system: 'Vault',
          });

        this.assignProvided(existingConnection, VaultConnection, [
          'enabled',
          'url',
          'globalToken',
          'useGlobalToken',
          'tokens',
        ]);

        return await existingConnection.save();
      } else if (createConnectionDto.system === SCP.name) {
        const SCPConnection = createConnectionDto as CreateSCPConnectionDto;

        const existingConnection = await this.connectionModel.findById(
          SCPConnection._id,
        );

        if (existingConnection && existingConnection.system === SCP.name) {
          for (const key in existingConnection) {
            if (key !== 'id' && !isEmpty(SCPConnection[key])) {
              existingConnection[key] = SCPConnection[key];
            }
          }

          this.assignProvided(existingConnection, SCPConnection, [
            'port',
            'hostKey',
          ]);

          // It belonged to a different server
          if (
            (existingConnection.isModified('host') ||
              existingConnection.isModified('port')) &&
            !existingConnection.isModified('hostKey')
          ) {
            existingConnection.set('hostKey', '');
          }

          return await existingConnection.save();
        } else {
          throw new BadRequestException('Invalid system id');
        }
      } else if (createConnectionDto.system === AWSConnection.name) {
        const AWSConn = createConnectionDto as CreateAWSConnectionDto;

        const existingConnection = await this.connectionModel.findById(
          AWSConn._id,
        );

        if (
          existingConnection &&
          existingConnection.system === AWSConnection.name
        ) {
          for (const key in existingConnection) {
            if (key !== 'id' && !isEmpty(AWSConn[key])) {
              existingConnection[key] = AWSConn[key];
            }
          }

          return await existingConnection.save();
        } else {
          throw new BadRequestException('Invalid system id');
        }
      } else if (createConnectionDto.system === AzureConnection.name) {
        const AzureConn = createConnectionDto as CreateAzureConnectionDto;

        const existingConnection = await this.connectionModel.findById(
          AzureConn._id,
        );

        if (
          existingConnection &&
          existingConnection.system === AzureConnection.name
        ) {
          for (const key in existingConnection) {
            if (key !== 'id' && !isEmpty(AzureConn[key])) {
              existingConnection[key] = AzureConn[key];
            }
          }

          return await existingConnection.save();
        } else {
          throw new BadRequestException('Invalid system id');
        }
      } else if (createConnectionDto.system === KubernetesConnection.name) {
        const KubernetesConn =
          createConnectionDto as CreateKubernetesConnectionDto;

        const existingConnection = await this.connectionModel.findById(
          KubernetesConn._id,
        );

        if (
          existingConnection &&
          existingConnection.system === KubernetesConnection.name
        ) {
          for (const key in existingConnection) {
            if (key !== 'id' && !isEmpty(KubernetesConn[key])) {
              existingConnection[key] = KubernetesConn[key];
            }
          }

          return await existingConnection.save();
        } else {
          throw new BadRequestException('Invalid system id');
        }
      } else {
        throw new BadRequestException('Invalid system name');
      }
    } else if (createConnectionDto.system === SCP.name) {
      const SCPConnection = createConnectionDto as CreateSCPConnectionDto;
      return await this.connectionModel.create(SCPConnection);
    } else if (createConnectionDto.system === AWSConnection.name) {
      const AWSConnection = createConnectionDto as CreateAWSConnectionDto;
      return await this.connectionModel.create(AWSConnection);
    } else if (createConnectionDto.system === AzureConnection.name) {
      const AzureConnection = createConnectionDto as CreateAzureConnectionDto;
      return await this.connectionModel.create(AzureConnection);
    } else if (createConnectionDto.system === KubernetesConnection.name) {
      const kubernetesConnection =
        createConnectionDto as CreateKubernetesConnectionDto;
      return await this.connectionModel.create(kubernetesConnection);
    }

    throw new BadRequestException('Invalid connection details');
  }

  /**
   * Changes only the fields which were provided in the request.
   */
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
  find(filter?: Statement): Promise<Array<Connection | LDAP | SCP | Vault>> {
    const newFilter = filterTranslator(filter);

    return this.connectionModel.find(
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
      return connection[0];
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
  async testConnection(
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
        const response = await axios.get(vaultConnection.url);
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

        await client.send(command);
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
        await client.getSecret(`${(Math.random() * 1e32).toString(36)}`);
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
   * Retrieves a variable from a Vault system based on the provided configuration and variable name.
   *
   * @param {any} configurationBases An object representing configuration bases and their associated values.
   * @param {string} variableName The name or path of the variable to retrieve from the Vault.
   * @return {Promise<string>} A promise that resolves to the value of the requested Vault variable, or an empty string if not found or disabled.
   */
  async getVaultVariable(configurationBases: any, variableName: string) {
    const connection: Vault = await this.connectionModel.findOne({
      system: Vault.name,
    });

    const vaultVariableName = variableName.replace(/.*\//, '');
    const vaultVariablePath = variableName.replace(/\/[^/]*$/, '');

    if (!connection.enabled) {
      return '';
    }

    if (connection.useGlobalToken) {
      const token = decryptPassword(connection.globalToken);
      return await this.requestVault(
        token,
        `${connection.url}/v1/${vaultVariablePath}`,
        vaultVariableName,
      );
    } else {
      for (const key in configurationBases) {
        const found = connection.tokens.find((el) => {
          return el.base === key && el.name === configurationBases[key];
        });

        if (found && found.token) {
          const token = decryptIfEncrypted(found.token);

          const value = await this.requestVault(
            token,
            `${connection.url}/v1/${vaultVariablePath}`,
            vaultVariableName,
          );

          if (value) {
            return value;
          }
        }
      }
    }

    return '';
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
   * @param {string} variableName - Name of the variable (secret) to retrieve from AWS Secrets Manager.
   * @param {string} valueKey - Key to specify which value to extract from the retrieved secret.
   * @return {Promise<any>} Resolves to the secret value retrieved from AWS Secrets Manager, or null if no valid connection is found. Throws an exception in case of an error.
   */
  async getAWSSMVariable(
    connections: AWSConnection[],
    configurationBases: any,
    variableName: string,
    _valueKey: string,
  ) {
    for (const connection of connections) {
      // Only an explicit false: connections saved without the flag stay active
      if (connection.enabled === false) {
        continue;
      }

      for (const item of connection.items) {
        let valid = true;
        for (const key in configurationBases) {
          if (item[key] && item[key] !== configurationBases[key]) {
            valid = false;
          }
        }

        if (valid) {
          const client = awsClientOf(connection);

          try {
            const command = new GetSecretValueCommand({
              SecretId: variableName,
              VersionStage: 'AWSCURRENT',
            });

            return await client.send(command);
          } catch (e) {
            throw new BadRequestException(e.message);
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
   * @param {string} variableName - The name of the variable (secret) to retrieve from Azure Key Vault.
   * @return {Promise<Secret>} A promise that resolves to the requested secret from Azure Key Vault or null if no valid connection is found or the variable is not retrieved.
   * @throws {BadRequestException} If an error occurs while connecting to Azure Key Vault or retrieving the secret.
   */
  async getAzureKeyVaultVariable(
    connections: AzureConnection[],
    configurationBases: any,
    variableName: string,
  ) {
    for (const connection of connections) {
      // Only an explicit false: connections saved without the flag stay active
      if (connection.enabled === false) {
        continue;
      }

      for (const item of connection.items) {
        let valid = true;
        for (const key in configurationBases) {
          if (item[key] && item[key] !== configurationBases[key]) {
            valid = false;
          }
        }

        if (valid) {
          try {
            const credentials = new ClientSecretCredential(
              connection.tenantId,
              connection.clientId,
              connection.clientSecret,
            );

            const url = connection.url;

            const client = new SecretClient(url, credentials);

            return await client.getSecret(variableName);
          } catch (e) {
            throw new BadRequestException(e.message);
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
        const matches = kubernetes
          ? matchesKubernetesDefinition(item, bases)
          : matchesScpUpload(item, bases);
        if (!matches) {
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
          if (namespaceError || secret.error) {
            result.outcome = 'failed';
            result.error = namespaceError ?? secret.error;
          }
        } else {
          result.destination = `${connection.host}:${connection.port ?? 22}:${item.path}`;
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
        const error = `The configuration could not be resolved: ${deliveryErrorOf(e)}`;
        for (const operation of pending) {
          this.finish(operation, error);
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
              this.finish(
                operation,
                deliveryErrorOf(e, [
                  operation.connection.token,
                  operation.connection.password,
                  operation.connection.key,
                ]),
              );
            }
          }
        };

        await Promise.all([run('SCP'), run('KubernetesConnection')]);
      }
    }

    return plan.operations.map((el) => el.result);
  }

  /**
   * Plans, runs and records the deliveries of a configuration.
   */
  async deliverConfiguration(
    userRoles: string[],
    configuration: Configuration,
    trigger: DeliveryTrigger,
    userId?: string,
    plan?: DeliveryPlan,
  ) {
    plan ??= await this.planDelivery(configuration);
    const results = await this.executeDelivery(plan, userRoles, configuration);
    await this.recordDelivery(results, trigger, userId);

    return results;
  }

  private finish(operation: DeliveryOperation, error?: string) {
    operation.result.outcome = error ? 'failed' : 'succeeded';
    operation.result.time = new Date().toISOString();
    if (error) {
      operation.result.error = error;
    }
  }

  /**
   * Each delivery is an entry of the audit log, kept as long as the others
   * (AUDIT_TTL). Failures are logged too.
   */
  private async recordDelivery(
    results: DeliveryResult[],
    trigger: DeliveryTrigger,
    userId?: string,
  ) {
    for (const result of results) {
      const where = `${result.integration} ${result.connectionId} #${result.definition} ${result.destination}`;
      if (result.outcome === 'failed') {
        this.logger.error(`Delivery ${where} failed: ${result.error}`);
      }

      try {
        await this.auditModel.create({
          entity: 'delivery',
          method: result.integration,
          url: result.destination,
          query: JSON.stringify({
            trigger,
            connectionId: result.connectionId,
            definition: result.definition,
            configurationId: result.configurationId,
            version: result.version,
          }),
          userId,
          status:
            result.outcome === 'succeeded'
              ? 'SUCCESS'
              : result.outcome === 'skipped'
                ? 'SKIPPED'
                : 'ERROR',
          statusCode: result.outcome,
          errorDescription: result.error,
        });
      } catch (e) {
        this.logger.error(`Error saving audit: ${e.message}`);
      }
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

  private async deliverSCP(operation: DeliveryOperation, effective: any) {
    const { connection, item } = operation;
    const template: RestConfiguration = await this.restModel.findById(
      item.template.id,
    );
    if (!template) {
      throw new Error('The template of the upload no longer exists');
    }

    const sftpConnection = new sftp();

    try {
      const hostKey = await this.connectSftp(sftpConnection, {
        ...connection,
        password: decryptIfEncrypted(connection.password),
        key: decryptIfEncrypted(connection.key),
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

  private async deliverKubernetes(
    operation: DeliveryOperation,
    effective: any,
  ) {
    const { connection, item, secretName } = operation;
    const headers = { Authorization: `Bearer ${connection.token}` };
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
   * Sends a request to retrieve data from a specified Vault endpoint and extracts the value of a given variable name.
   *
   * @param {string} token - The authentication token required to access the Vault endpoint.
   * @param {string} url - The URL of the Vault endpoint.
   * @param {string} variableName - The name of the variable to extract from the Vault response data.
   * @return {Promise<string>} A promise that resolves to the value of the specified variable if present; an empty string is returned otherwise.
   */
  private async requestVault(token: string, url: string, variableName) {
    let vaultResponse = null;
    try {
      vaultResponse = await axios({
        url: url,
        method: 'GET',
        headers: {
          'X-Vault-Token': token,
        },
      });
    } catch (e) {
      // Ignore
    }

    if (
      vaultResponse &&
      vaultResponse?.status === 200 &&
      vaultResponse?.data?.data?.data
    ) {
      const output = vaultResponse.data.data.data;
      if (output[variableName]) {
        return output[variableName];
      }
    }

    return '';
  }
}
