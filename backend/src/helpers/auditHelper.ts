import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { Audit } from '../modules/audits/audits.schema';
import {
  errorForAudit,
  pathOf,
  SANITIZER_VERSION,
  serializeForAudit,
} from './auditSanitizer';

export { serializeForAudit } from './auditSanitizer';

/**
 * Saves an audit entry, without the secrets the request contains. Never
 * rejects, a failed write is only logged.
 */
export const saveAudit = async (
  auditModel: Model<any>,
  logger: Logger,
  request: any,
  result: Pick<Audit, 'status' | 'statusCode' | 'errorDescription'>,
) => {
  try {
    const pathname: string = request._parsedUrl.pathname;
    const url = pathOf(pathname);
    const query = serializeForAudit(request.query);
    const body = serializeForAudit(request.body);
    const error = errorForAudit(result.errorDescription);
    const username = request.__userData?.username;

    await auditModel.create({
      entity: url.split('/')[1],
      method: request.method,
      query: query.value ?? '{}',
      body: body.value,
      url,
      userId: request.__userData?._id,
      // The name at the time of the request: users can be renamed or deleted
      ...(typeof username === 'string' ? { username } : {}),
      status: result.status,
      statusCode: result.statusCode,
      errorDescription: error.value,
      redaction: {
        version: SANITIZER_VERSION,
        url: url !== pathname,
        query: query.redacted || query.masked,
        body: body.redacted || body.masked,
        errorDescription: error.redacted || error.masked,
      },
    });
  } catch (e) {
    logger.error(`Error saving audit: ${e.message}`);
  }
};
