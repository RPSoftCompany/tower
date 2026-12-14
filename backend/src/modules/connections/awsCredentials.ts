import { createHash } from 'crypto';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { fromTokenFile } from '@aws-sdk/credential-provider-web-identity';

export interface AWSCredentialsSettings {
  region: string;
  authType?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  roleArn?: string;
  webIdentityTokenFile?: string;
  roleSessionName?: string;
}

type RoleAssumer = Parameters<
  typeof fromTokenFile
>[0]['roleAssumerWithWebIdentity'];

/**
 * The configuration of a Secrets Manager client for a connection.
 *
 * - accessKey (also when not set, as connections saved before): the keys
 * - webIdentity: temporary credentials of the role, from AWS STS
 *   AssumeRoleWithWebIdentity with the OIDC token in the file
 * - environment: the default chain of the AWS SDK (environment variables,
 *   EKS, instance roles...)
 *
 * @param {AWSCredentialsSettings} connection
 * @param {RoleAssumer} roleAssumer - Replaces the call to AWS STS, in tests
 */
export const awsClientConfig = (
  connection: AWSCredentialsSettings,
  roleAssumer?: RoleAssumer,
) => {
  const region = connection.region;
  if (connection.authType === 'environment') {
    return { region };
  }
  if (connection.authType === 'webIdentity') {
    return {
      region,
      credentials: fromTokenFile({
        roleArn: connection.roleArn,
        webIdentityTokenFile: connection.webIdentityTokenFile || undefined,
        roleSessionName: connection.roleSessionName || 'tower',
        clientConfig: { region },
        roleAssumerWithWebIdentity: roleAssumer,
      }),
    };
  }
  return {
    region,
    credentials: {
      accessKeyId: connection.accessKeyId,
      secretAccessKey: connection.secretAccessKey,
    },
  };
};

const clients = new Map<string, SecretsManagerClient>();

/**
 * A client for the connection, kept while its settings stay the same, so
 * that temporary credentials are reused until they expire.
 *
 * @param {AWSCredentialsSettings} connection
 */
export const awsClientOf = (connection: AWSCredentialsSettings) => {
  const key = createHash('sha256')
    .update(
      JSON.stringify([
        connection.region,
        connection.authType ?? 'accessKey',
        connection.accessKeyId,
        connection.secretAccessKey,
        connection.roleArn,
        connection.webIdentityTokenFile,
        connection.roleSessionName,
      ]),
    )
    .digest('hex');
  let client = clients.get(key);
  if (!client) {
    if (clients.size >= 100) {
      clients.clear();
    }
    client = new SecretsManagerClient(awsClientConfig(connection));
    clients.set(key, client);
  }
  return client;
};
