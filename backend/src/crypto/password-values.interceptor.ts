import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, Observable } from 'rxjs';
import { withoutPasswordValues } from './passwordVariables';

const SHOWS_PASSWORDS = 'showsPasswords';

/**
 * Marks a handler whose response deliberately holds passwords (reveal,
 * export with passwords): it is not redacted, and still not cached.
 */
export const ShowsPasswords = () => SetMetadata(SHOWS_PASSWORDS, true);

/**
 * Responses of configurations and constant variables: never cached, and
 * without values of passwords (see withoutPasswordValues), unless the handler
 * is marked with ShowsPasswords.
 */
@Injectable()
export class PasswordValuesInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    context.switchToHttp().getResponse().setHeader('Cache-Control', 'no-store');

    if (this.reflector.get<boolean>(SHOWS_PASSWORDS, context.getHandler())) {
      return next.handle();
    }

    return next.handle().pipe(map(withoutPasswordValues));
  }
}
