import { Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { Audit } from '../modules/audits/audits.schema';
import {
  errorForAudit,
  pathOf,
  SANITIZER_VERSION,
  serializeForAudit,
  STRUCTURED_ERROR,
} from './auditSanitizer';
import { messageForLog } from './errorForLog';

export { serializeForAudit } from './auditSanitizer';

/**
 * Saves an audit entry, without the secrets the request contains. Errors are
 * saved as a summary: class, code, and only a permitted message. Never
 * rejects, a failed write is only logged.
 */
export const saveAudit = async (
  auditModel: Model<any>,
  logger: Logger,
  request: any,
  result: Pick<Audit, 'status' | 'statusCode'> & {
    /** The error, or its message: only a summary of it is saved */
    error?: unknown;
  },
) => {
  try {
    const pathname: string = request._parsedUrl.pathname;
    const url = pathOf(pathname);
    const query = serializeForAudit(request.query);
    // A handler may record a summary instead of the request body
    // (export with passwords: how many were included)
    const body = serializeForAudit(request.__auditBody ?? request.body);
    const error = errorForAudit(result.error);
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
        // A message was left out of the error
        errorDescription: error.omitted,
        errorFormat: STRUCTURED_ERROR,
      },
    });
  } catch (e) {
    logger.error(`Error saving audit: ${messageForLog(e)}`);
  }
};
