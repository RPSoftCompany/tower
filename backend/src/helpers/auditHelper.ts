import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { Audit } from '../modules/audits/audits.schema';

const MASK = '***';

// searchText is a variable's value, headers of hooks often contain tokens
const SENSITIVE_NAME =
  /passw(or)?d|passphrase|secret|token|credential|authorization|cookie|(api|access|private)_?-?key|^key$|^headers$|^searchText$/i;

const redact = (value: any, name = ''): any => {
  if (value === null || ['undefined', 'boolean'].includes(typeof value)) {
    return value;
  }

  if (SENSITIVE_NAME.test(name)) {
    return MASK;
  }

  if (Array.isArray(value)) {
    return value.map((el) => redact(el));
  }

  if (typeof value === 'object') {
    // Configuration and constant variables
    const secretVariable =
      value.type === 'password' || SENSITIVE_NAME.test(`${value.name}`);

    return Object.fromEntries(
      Object.entries(value).map(([key, el]) => [
        key,
        secretVariable && key === 'value' ? MASK : redact(el, key),
      ]),
    );
  }

  // For example, the filter query parameter
  if (typeof value === 'string' && /^\s*[{[]/.test(value)) {
    try {
      return JSON.stringify(redact(JSON.parse(value)));
    } catch (e) {
      // Not a JSON
    }
  }

  return value;
};

/**
 * Serializes an object for the audit log, without the secrets it contains.
 */
export const serializeForAudit = (value: any) =>
  value ? JSON.stringify(redact(value)) : undefined;

/**
 * Saves an audit entry. Never rejects, a failed write is only logged.
 */
export const saveAudit = async (
  auditModel: Model<any>,
  logger: Logger,
  request: any,
  result: Pick<Audit, 'status' | 'statusCode' | 'errorDescription'>,
) => {
  try {
    const pathname = request._parsedUrl.pathname;

    await auditModel.create({
      entity: pathname.split('/')[1],
      method: request.method,
      query: serializeForAudit(request.query) ?? '{}',
      body: serializeForAudit(request.body),
      url: pathname,
      userId: request.__userData?._id,
      ...result,
    });
  } catch (e) {
    logger.error(`Error saving audit: ${e.message}`);
  }
};
