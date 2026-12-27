import { HttpException, HttpStatus } from '@nestjs/common';

/** Where the secrets of variables are read from, as messages name them */
export type SecretProvider =
  'Vault' | 'AWS Secrets Manager' | 'Azure Key Vault';

/**
 * Why a secret was not read:
 *
 * missing: the provider answered that it does not exist, or has no such name.
 * denied: the credential was refused, or may not read it.
 * unavailable: no usable answer: connection, DNS, certificate, 429, 5xx...
 * timeout: no complete answer in time.
 */
export type SecretFailure = 'missing' | 'denied' | 'unavailable' | 'timeout';

const STATUS: Record<SecretFailure, HttpStatus> = {
  missing: HttpStatus.BAD_REQUEST,
  denied: HttpStatus.BAD_GATEWAY,
  unavailable: HttpStatus.BAD_GATEWAY,
  timeout: HttpStatus.GATEWAY_TIMEOUT,
};

const REASON: Record<SecretFailure, string> = {
  missing: 'it does not exist',
  denied: 'access was denied',
  unavailable: 'the provider is not available',
  timeout: 'the provider did not answer in time',
};

/**
 * A secret that could not be read: the configuration is neither served nor
 * delivered. The message is Tower's own: what a provider says can contain
 * accounts, users, addresses and paths.
 */
export class SecretReadError extends HttpException {
  constructor(
    readonly provider: SecretProvider,
    readonly failure: SecretFailure,
    readonly connectionId: string,
    variable?: string,
  ) {
    super(
      `The ${provider} secret${
        variable ? ` of the variable ${variable}` : ''
      } could not be read: ${REASON[failure]}`,
      STATUS[failure],
    );
  }
}

/** Ends a call that does not answer before the signal of its limit */
export class SecretTimeoutError extends Error {
  constructor() {
    super('No answer in time');
    this.name = 'SecretTimeoutError';
  }
}

/**
 * The result of a call, or SecretTimeoutError once the signal is aborted. The
 * signal is also given to the calls, to close their connections, but does not
 * end all of them: signing in to AWS STS and to Microsoft Entra ignores it.
 */
export const endedBy = async <T>(
  signal: AbortSignal,
  call: () => Promise<T>,
): Promise<T> => {
  if (signal.aborted) {
    throw new SecretTimeoutError();
  }

  let onAbort: () => void;
  const ended = new Promise<never>((_, reject) => {
    onAbort = () => reject(new SecretTimeoutError());
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([call(), ended]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
};

const failureOfStatus = (status: unknown): SecretFailure =>
  status === 404
    ? 'missing'
    : status === 401 || status === 403
      ? 'denied'
      : 'unavailable';

/** Vault answers 403 also for a token that is not valid */
export const vaultFailureOf = (e: any): SecretFailure =>
  e instanceof SecretTimeoutError
    ? 'timeout'
    : failureOfStatus(e?.response?.status);

/** AWS answers 400 to most errors: their names tell them apart */
export const awsFailureOf = (e: any): SecretFailure => {
  if (e instanceof SecretTimeoutError) {
    return 'timeout';
  }

  const name = `${e?.name ?? ''}`;
  // InvalidRequestException: the secret is scheduled for deletion
  if (/^(ResourceNotFound|InvalidRequest)Exception$/.test(name)) {
    return 'missing';
  }
  if (
    /AccessDenied|UnrecognizedClient|Signature|Token|CredentialsProvider|IDPRejectedClaim/.test(
      name,
    )
  ) {
    return 'denied';
  }

  const failure = failureOfStatus(e?.$metadata?.httpStatusCode);
  return failure === 'missing' ? 'unavailable' : failure;
};

/** Errors of OAuth that refuse the application, not those of the connection */
const REFUSED_SIGN_IN =
  /^(invalid_client|unauthorized_client|invalid_grant|access_denied|invalid_request)$/;

export const azureFailureOf = (e: any): SecretFailure => {
  if (e instanceof SecretTimeoutError) {
    return 'timeout';
  }

  // Signing in: the reason is in the cause, or in the answer of Entra
  const code = e?.cause?.errorCode ?? e?.errorResponse?.error;
  return REFUSED_SIGN_IN.test(`${code ?? ''}`)
    ? 'denied'
    : failureOfStatus(e?.statusCode);
};
