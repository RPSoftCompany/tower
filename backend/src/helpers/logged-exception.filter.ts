import {
  ArgumentsHost,
  Catch,
  HttpException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { errorForLog } from './errorForLog';

/**
 * Unexpected errors, which Nest would log with their whole message, are
 * logged as errorForLog shows them; the answer is the same 500.
 */
@Catch()
export class LoggedExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('ExceptionsHandler');

  catch(exception: unknown, host: ArgumentsHost) {
    if (exception instanceof HttpException || host.getType() !== 'http') {
      return super.catch(exception, host);
    }

    this.logger.error(errorForLog(exception));
    return super.catch(new InternalServerErrorException(), host);
  }
}
