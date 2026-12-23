import { Logger } from '@nestjs/common';
import { ClientSession, Model } from 'mongoose';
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
    await writeAudit(auditModel, request, result);
  } catch (e) {
    logger.error(`Error saving audit: ${messageForLog(e)}`);
  }
};

// Transactional callers must propagate failures to the transaction owner.
export const writeAudit = async (
  auditModel: Model<Audit>,
  request: Parameters<typeof saveAudit>[2],
  result: Parameters<typeof saveAudit>[3],
  session?: ClientSession,
) => {
  const pathname: string = request._parsedUrl.pathname;
  const url = pathOf(pathname);
  // The authentication guard can audit a rejected lookup before it reaches
  // the handler. Keep directory search terms and search IDs out of that audit.
  const directoryLookup =
    /^\/authenticationProviders\/[^/]+\/group-search(?:-result)?\/?$/i.test(
      pathname,
    );
  const query = serializeForAudit(directoryLookup ? {} : request.query);
  // A handler may record a summary instead of the request body
  // (export with passwords: how many were included)
  const body = serializeForAudit(
    directoryLookup ? {} : (request.__auditBody ?? request.body),
  );
  const error = errorForAudit(result.error);
  const username = request.__userData?.username;

  const event = {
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
  };
  if (session) {
    await auditModel.create([event], { session });
  } else {
    await auditModel.create(event);
  }
};
