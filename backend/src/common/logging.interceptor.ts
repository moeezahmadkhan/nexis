import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const { method, url, body } = request;
    const now = Date.now();

    return next.handle().pipe(
      tap({
        next: (data) => {
          this.logger.log(
            `${method} ${url} ${Date.now() - now}ms - Body: ${JSON.stringify(body)} - Response: ${JSON.stringify(data).substring(0, 100)}...`
          );
        },
        error: (err) => {
          this.logger.error(
            `${method} ${url} ${Date.now() - now}ms - Body: ${JSON.stringify(body)} - Error: ${err.message}`
          );
        },
      }),
    );
  }
}
