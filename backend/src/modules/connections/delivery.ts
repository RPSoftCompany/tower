import { HttpException } from '@nestjs/common';
import { STATUS_CODES } from 'http';
import { UnreadableSecretError } from '../../crypto/secrets';
import { SafeError } from '../../helpers/safeError';
import { BaseConfiguration } from '../base-configurations/base-configurations.schema';

/**
 * Integrations that write a configuration somewhere when it, or its constant
 * variables, are saved.
 */
export type DeliveryIntegration = 'KubernetesConnection' | 'SCP' | 'Hook';

/**
 * pending: waits for the earlier deliveries to its destination.
 * running: sent, or being sent, by an instance.
 * succeeded, failed: what the destination answered.
 * unknown: sent, but no answer arrived (timeout, connection lost, the
 * instance stopped); the destination may or may not have it.
 * skipped: the definition no longer applies, or its connection is disabled.
 * refused: the user who started it may no longer deliver this configuration.
 */
export type DeliveryOutcome =
  | 'pending'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'unknown'
  | 'skipped'
  | 'refused';

export type DeliveryTrigger =
  'configuration' | 'constantVariables' | 'redelivery';

/**
 * One delivery of a configuration by one definition of one connection. It
 * never contains credentials or values of variables.
 */
export interface DeliveryResult {
  integration: DeliveryIntegration;
  connectionId: string;
  // Position of the definition in the connection, from 1
  definition: number;
  // Kubernetes: namespace/secret, SCP: host:port:path
  destination: string;
  // The same destination has the same key, whichever connection writes to it
  destinationKey?: string;
  configurationId?: string;
  version?: number;
  outcome: DeliveryOutcome;
  error?: string;
  time?: string;
}

/**
 * Values of every base of a configuration, in the order of the bases, null
 * for a base it does not use. Both saving a configuration and saving constant
 * variables match definitions against this.
 */
export const configurationBasesOf = (
  allBases: Pick<BaseConfiguration, 'name'>[],
  configuration: any,
): Record<string, string | null> => {
  const bases: Record<string, string | null> = {};
  for (const base of allBases) {
    bases[base.name] = configuration?.[base.name] || null;
  }

  return bases;
};

/**
 * Whether a definition (a Kubernetes Secret definition, an SCP upload, an AWS
 * Secrets Manager or Azure Key Vault rule) applies to a configuration, for
 * every base that exists:
 *
 * - a value: only that value;
 * - null: any value, also none;
 * - missing (or empty): only a configuration without a value for that base.
 *
 * A missing value never means any value, so adding a base keeps definitions
 * matching the configurations they matched, which have no value for it.
 */
export const matchesDefinition = (
  item: Record<string, unknown>,
  bases: Record<string, string | null>,
) =>
  Object.keys(bases).every((base) => {
    const value = item?.[base];
    if (value === null) {
      return true;
    }

    if (value === undefined || value === '') {
      return bases[base] === null;
    }

    return value === bases[base];
  });

// https://kubernetes.io/docs/concepts/overview/working-with-objects/names/
const DNS_LABEL = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?$/;
const DNS_SUBDOMAIN =
  /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;

/**
 * Why a namespace is not valid (an RFC 1123 label), or undefined.
 */
export const kubernetesNamespaceError = (namespace: unknown) => {
  const value = `${namespace ?? ''}`;
  if (!value) {
    return 'The namespace is empty';
  }
  if (value.length > 63 || !DNS_LABEL.test(value)) {
    return `"${value}" is not a valid namespace: use at most 63 lowercase letters, digits and "-", starting and ending with a letter or digit`;
  }

  return undefined;
};

/**
 * Why a Secret name is not valid (an RFC 1123 subdomain), or undefined.
 */
export const kubernetesSecretNameError = (name: string) => {
  if (name.length > 253 || !DNS_SUBDOMAIN.test(name)) {
    return `"${name}" is not a valid Secret name: use at most 253 lowercase letters, digits, "-" and ".", starting and ending with a letter or digit`;
  }

  return undefined;
};

/**
 * The name of the Secret a definition writes, as before: its own name, or the
 * value of the last base the configuration uses, with {Base} replaced by the
 * value of the base and in lowercase. Names that are not valid in Kubernetes
 * are an error and are never changed into valid ones.
 */
export const kubernetesSecretName = (
  item: Record<string, unknown>,
  bases: Record<string, string | null>,
):
  { name: string; error?: undefined } | { name?: undefined; error: string } => {
  let name = item.__secretName__ ? `${item.__secretName__}` : '';
  const names = Object.keys(bases);

  for (let i = names.length - 1; !name && i >= 0; i--) {
    name = bases[names[i]] ?? '';
  }

  if (!name) {
    return {
      error:
        'No Secret name: the definition has none, and the configuration has no base values',
    };
  }

  for (const base of names) {
    const token = `{${base}}`;
    if (name.includes(token)) {
      if (bases[base] === null) {
        return {
          error: `The Secret name uses ${token}, but the configuration has no value for ${base}`,
        };
      }
      name = name.split(token).join(bases[base]);
    }
  }

  name = name.toLowerCase();
  const error = kubernetesSecretNameError(name);

  return error ? { error } : { name };
};

/**
 * URL of the Secrets of a namespace, or of one Secret. The URL of the cluster
 * is used as saved, so that paths of proxies keep working; the namespace and
 * the name are path segments.
 */
export const kubernetesSecretsUrl = (
  clusterUrl: string,
  namespace: string,
  name?: string,
) =>
  `${clusterUrl}/api/v1/namespaces/${encodeURIComponent(namespace)}/secrets` +
  (name === undefined ? '' : `/${encodeURIComponent(name)}`);

/**
 * The identity of a destination, for ordering the deliveries to it:
 * Kubernetes: the scheme, host, port and path of the cluster, the namespace
 * and the Secret; SCP: the host, port and path. Undefined when it is not
 * known, such as a Secret without a valid name.
 */
export const destinationKeyOf = (
  integration: DeliveryIntegration,
  connection: any,
  item: any,
  secretName?: string,
): string | undefined => {
  if (integration === 'KubernetesConnection') {
    if (!secretName) {
      return undefined;
    }
    let cluster = `${connection.url ?? ''}`;
    try {
      const url = new URL(cluster);
      const port = url.port || (url.protocol === 'http:' ? '80' : '443');
      cluster = `${url.protocol}//${url.hostname.toLowerCase()}:${port}${url.pathname.replace(/\/+$/, '')}`;
    } catch {
      // Kept as it is: the delivery fails with its own error
    }
    return JSON.stringify(['k8s', cluster, connection.namespace, secretName]);
  }

  return JSON.stringify([
    'scp',
    `${connection.host ?? ''}`.toLowerCase(),
    Number(connection.port ?? 22),
    item?.path,
  ]);
};

/**
 * Whether a request may have reached its destination without an answer: the
 * outcome is unknown, not failed.
 */
export const isAmbiguousError = (e: any) =>
  !e?.response &&
  (['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'EPIPE'].includes(e?.code) ||
    /socket hang up/i.test(`${e?.message ?? ''}`));

const MAX_ERROR = 300;

/**
 * Tower's own error behind another: axios and its redirects wrap what
 * Tower's checks throw.
 */
const ownErrorOf = (e: any): Error | undefined => {
  for (let depth = 0; e && depth < 5; depth++, e = e.cause) {
    if (
      e instanceof SafeError ||
      e instanceof UnreadableSecretError ||
      e instanceof HttpException
    ) {
      return e;
    }
  }

  return undefined;
};

/**
 * A message for an error of a delivery, which an administrator can act on.
 *
 * It is logged, recorded and answered, so it has only Tower's own words, the
 * status of the answer and codes of Node.js. The text of the answer, or of an
 * error Tower did not write, is never repeated: a destination can send back
 * what it was sent, and that cannot be found reliably by searching for the
 * values (they may be encoded, escaped, cut or very short).
 */
export const deliveryErrorOf = (e: any): string => {
  const status = e?.response?.status;
  const own = ownErrorOf(e);
  let message: string;

  if (status === 401) {
    message = 'The access token was not accepted (401 Unauthorized)';
  } else if (status === 403) {
    message = 'The access token is not allowed to do this (403 Forbidden)';
  } else if (status) {
    const name = STATUS_CODES[status];
    message = `Rejected with ${Number(status)}${name ? ` (${name})` : ''}`;
  } else if (own) {
    message = own.message;
  } else if (e?.code === 'ECONNABORTED' || e?.code === 'ETIMEDOUT') {
    message = 'No answer in time';
  } else if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e?.code)) {
    message = `Could not connect (${e.code})`;
  } else if (['ECONNRESET', 'EPIPE'].includes(e?.code)) {
    message = `The connection was lost (${e.code})`;
  } else if (/^[A-Z][A-Z0-9_]{2,60}$/.test(`${e?.code ?? ''}`)) {
    // Such as CERT_HAS_EXPIRED
    message = `The delivery failed (${e.code})`;
  } else {
    const type = e instanceof Error ? e.constructor.name : 'Error';
    message = `The delivery failed for an unexpected reason${type === 'Error' ? '' : ` (${type})`}`;
  }

  return message.length > MAX_ERROR
    ? `${message.slice(0, MAX_ERROR - 1)}…`
    : message;
};

// https://datatracker.ietf.org/doc/html/draft-ietf-secsh-filexfer-02#section-7
const SFTP_STATUS: Record<number, string> = {
  2: 'No such file or directory on the server',
  3: 'Permission denied by the server',
  4: 'The server could not write the file',
  8: 'The server does not support the upload',
};

/**
 * An error of an SFTP connection or upload in Tower's own words; the server
 * writes the text of its errors. Errors with a code of Node.js stay as they
 * are, for deliveryErrorOf and isAmbiguousError.
 */
export const sftpErrorOf = (e: any): Error => {
  const message = `${e?.message ?? ''}`;

  if (typeof e?.code === 'number') {
    // Also the reason of a disconnection is a number, with another meaning
    return new SafeError(
      message.startsWith('_put: Write stream error')
        ? (SFTP_STATUS[e.code] ?? 'The server refused the upload')
        : 'The server closed the connection',
    );
  }
  if (/All configured authentication methods failed/.test(message)) {
    return new SafeError(
      'The server did not accept the user name with this password or key',
    );
  }
  if (/Timed out while waiting for handshake/.test(message)) {
    return new SafeError('No answer in time');
  }
  if (/Cannot parse privateKey/.test(message)) {
    return new SafeError('The private key of the connection cannot be read');
  }

  return e;
};

export interface DeliveryOperation {
  result: DeliveryResult;
  connection: any;
  item: any;
  // Kubernetes, when the name is valid
  secretName?: string;
}

export interface DeliveryPlan {
  operations: DeliveryOperation[];
  allBases: BaseConfiguration[];
}

// Each request to a cluster, so that a delivery always ends
export const KUBERNETES_TIMEOUT_MS = 30_000;
