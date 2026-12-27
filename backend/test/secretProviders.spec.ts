import {
  awsFailureOf,
  azureFailureOf,
  endedBy,
  SecretReadError,
  SecretTimeoutError,
  vaultFailureOf,
} from '../src/modules/connections/secretProviders';

describe('secretProviders', () => {
  const status = (httpStatusCode: number, name = 'Error') => ({
    name,
    $metadata: { httpStatusCode },
  });

  it.each([
    [{ response: { status: 401 } }, 'denied'],
    [{ response: { status: 403 } }, 'denied'],
    [{ response: { status: 404 } }, 'missing'],
    [{ response: { status: 429 } }, 'unavailable'],
    [{ response: { status: 503 } }, 'unavailable'],
    [{ code: 'ECONNREFUSED' }, 'unavailable'],
    [new SecretTimeoutError(), 'timeout'],
  ])('Vault: %j is %s', (error, failure) => {
    expect(vaultFailureOf(error)).toBe(failure);
  });

  it.each([
    [status(400, 'ResourceNotFoundException'), 'missing'],
    [status(400, 'InvalidRequestException'), 'missing'],
    [status(400, 'AccessDeniedException'), 'denied'],
    [status(403, 'AccessDenied'), 'denied'],
    [status(400, 'ExpiredTokenException'), 'denied'],
    [status(403, 'InvalidSignatureException'), 'denied'],
    [status(400, 'InvalidIdentityToken'), 'denied'],
    [{ name: 'CredentialsProviderError' }, 'denied'],
    [status(400, 'ThrottlingException'), 'unavailable'],
    [status(500, 'InternalServiceError'), 'unavailable'],
    // Not Secrets Manager: a proxy, or a wrong address
    [status(404), 'unavailable'],
    [{ name: 'Error', code: 'ENOTFOUND' }, 'unavailable'],
    [new SecretTimeoutError(), 'timeout'],
  ])('AWS: %j is %s', (error, failure) => {
    expect(awsFailureOf(error)).toBe(failure);
  });

  it.each([
    [{ statusCode: 404 }, 'missing'],
    [{ statusCode: 401 }, 'denied'],
    [{ statusCode: 403 }, 'denied'],
    [{ statusCode: 429 }, 'unavailable'],
    [{ statusCode: 500 }, 'unavailable'],
    [{ cause: { errorCode: 'invalid_client' } }, 'denied'],
    [{ cause: { errorCode: 'network_error' } }, 'unavailable'],
    [{ code: 'ENOTFOUND' }, 'unavailable'],
    [new SecretTimeoutError(), 'timeout'],
  ])('Azure: %j is %s', (error, failure) => {
    expect(azureFailureOf(error)).toBe(failure);
  });

  it.each([
    ['missing', 400],
    ['denied', 502],
    ['unavailable', 502],
    ['timeout', 504],
  ] as const)('%s answers %d, naming the variable', (failure, code) => {
    const error = new SecretReadError('Vault', failure, 'id', 'db.password');
    expect(error.getStatus()).toBe(code);
    expect(error.message).toMatch(
      /^The Vault secret of the variable db\.password could not be read: /,
    );
  });

  it('ends a call that ignores the signal, and starts none after it', async () => {
    const controller = new AbortController();
    const call = jest.fn(() => new Promise(() => undefined));
    const waiting = endedBy(controller.signal, call);
    controller.abort();
    await expect(waiting).rejects.toBeInstanceOf(SecretTimeoutError);
    await expect(endedBy(controller.signal, call)).rejects.toBeInstanceOf(
      SecretTimeoutError,
    );
    expect(call).toHaveBeenCalledTimes(1);
  });
});
