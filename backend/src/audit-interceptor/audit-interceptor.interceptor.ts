import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  Scope,
} from '@nestjs/common';
import { catchError, Observable, tap } from 'rxjs';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Audit } from '../modules/audits/audits.schema';
import { AuditsModule } from '../modules/audits/audits.module';
import { saveAudit } from '../helpers/auditHelper';
import { errorForLog } from '../helpers/errorForLog';

@Injectable({ scope: Scope.REQUEST })
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    @InjectModel(Audit.name) private auditModel: Model<AuditsModule>,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<any>> {
    const http = context.switchToHttp();
    const request = http.getRequest();

    return next.handle().pipe(
      tap(() => {
        void saveAudit(this.auditModel, this.logger, request, {
          status: 'SUCCESS',
          statusCode: http.getResponse().statusCode,
        });
      }),
      catchError((err) => {
        void saveAudit(this.auditModel, this.logger, request, {
          status: 'ERROR',
          statusCode: err.status ? err.status : -1,
          error: err,
        });

        this.logger.error(errorForLog(err));

        throw err;
      }),
    );
  }
}
