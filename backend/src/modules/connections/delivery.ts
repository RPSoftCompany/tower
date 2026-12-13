import { BaseConfiguration } from '../base-configurations/base-configurations.schema';

/**
 * Integrations that write a configuration somewhere when it, or its constant
 * variables, are saved.
 */
export type DeliveryIntegration = 'KubernetesConnection' | 'SCP';

/**
 * pending: planned, runs in the background after the save.
 * succeeded, failed: what the destination answered.
 * skipped: the definition matches, but its connection is disabled.
 */
export type DeliveryOutcome = 'pending' | 'succeeded' | 'failed' | 'skipped';

export type DeliveryTrigger = 'configuration' | 'constantVariables';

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
 * Kubernetes: null is any value. A base the definition has no value for,
 * for example one added after it was saved, matches no configuration.
 */
export const matchesKubernetesDefinition = (
  item: Record<string, unknown>,
  bases: Record<string, string | null>,
) =>
  Object.keys(bases).every(
    (base) => item[base] === null || item[base] === bases[base],
  );

/**
 * SCP: exactly the same values, null for a base the configuration does not
 * use. A base the upload has no value for matches no configuration.
 */
export const matchesScpUpload = (
  item: Record<string, unknown>,
  bases: Record<string, string | null>,
) => Object.keys(bases).every((base) => item[base] === bases[base]);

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

const MAX_ERROR = 300;

/**
 * A message for an error of a delivery, which an administrator can act on.
 * Credentials and other secrets given are removed from it.
 */
export const deliveryErrorOf = (e: any, secrets: unknown[] = []): string => {
  const status = e?.response?.status;
  const detail = e?.response?.data?.message;
  let message: string;

  if (status === 401) {
    message = 'The access token was not accepted (401 Unauthorized)';
  } else if (status === 403) {
    message = `The access token is not allowed to do this (403 Forbidden)${detail ? `: ${detail}` : ''}`;
  } else if (status) {
    message = `Rejected with ${status}${detail ? `: ${detail}` : ''}`;
  } else if (e?.code === 'ECONNABORTED' || e?.code === 'ETIMEDOUT') {
    message = 'No answer in time';
  } else if (['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(e?.code)) {
    message = `Could not connect (${e.code})`;
  } else {
    message = `${e?.message ?? e ?? 'Unknown error'}`;
  }

  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 4) {
      message = message.split(secret).join('***');
    }
  }

  return message.length > MAX_ERROR
    ? `${message.slice(0, MAX_ERROR - 1)}…`
    : message;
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
