import { BadRequestException, Logger } from '@nestjs/common';
import { errorForLog } from './errorForLog';

export const CRUDExceptionWrapper = async (fn: () => Promise<any>) => {
  const logger = new Logger(CRUDExceptionWrapper.name);

  try {
    return await fn();
  } catch (e) {
    if (e.code === 11000) {
      // Duplicate unique key. The message of the database names collections,
      // indexes and values
      throw new BadRequestException(
        'A record with these values already exists',
      );
    } else if (e.message && e.message.startsWith('Cast to ObjectId failed')) {
      throw new BadRequestException(e.message);
    } else if (e.name === 'ValidationError') {
      throw new BadRequestException(e.message);
    } else {
      logger.error(errorForLog(e));
      throw e;
    }
  }
};
