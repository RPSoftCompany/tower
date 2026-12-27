/**
 * Main application entry point that configures and bootstraps the NestJS application.
 * Handles SSL, Swagger, OIDC, static file serving, and CORS configurations.
 */

// First: the modules below read the environment when they are imported
import './loadEnv';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger, ValidationPipe } from '@nestjs/common';
import process from 'process';
import history from 'connect-history-api-fallback';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import * as express from 'express';
import * as fs from 'fs';
import {
  EXPLORER_POLICY,
  policy,
  securityHeaders,
  UI_POLICY,
} from './helpers/securityHeaders';
import { loadKeyring, startupErrorOf } from './crypto/startup';
import { LoggedExceptionFilter } from './helpers/logged-exception.filter';
import { errorForLog } from './helpers/errorForLog';
import {
  auditTtlDays,
  maxRequestSize,
  secretsTimeout,
  tokenHeaders,
  tokenTtl,
} from './helpers/settings';

async function bootstrap() {
  // Initialize logger for the application
  const logger = new Logger('Tower');

  // Configure logging level from environment variable or use defaults
  const logLevel = process.env.LOG_LEVEL
    ? JSON.parse(process.env.LOG_LEVEL)
    : ['log', 'error'];

  // Invalid settings stop Tower here, not at the first request that reads them
  try {
    tokenTtl();
    tokenHeaders();
    auditTtlDays();
    maxRequestSize();
    secretsTimeout();
  } catch (e) {
    logger.error((e as Error).message);
    process.exit(1);
  }

  // Keys first: without them nothing starts (docs/cryptography-4.0.md)
  try {
    await loadKeyring(process.env.DATABASE_URL);
  } catch (e) {
    logger.error(startupErrorOf(e));
    process.exit(1);
  }

  if (process.env.SECRET !== undefined) {
    logger.warn(
      'SECRET is no longer used and is ignored: Tower 4.0 uses TOWER_MASTER_KEY',
    );
  }
  delete process.env.SECRET;

  // Load SSL certificate paths from environment variables
  const sslKey = process.env.SSL_KEY_PATH ? process.env.SSL_KEY_PATH : null;
  const sslCert = process.env.SSL_CERT_PATH ? process.env.SSL_CERT_PATH : null;

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    cors:
      process.env.NODE_ENV === 'development' || process.env.CORS === 'true'
        ? {
            origin: true,
            // Needed only by the development server of the UI. Other websites
            // must not be able to use the session of the UI
            credentials: process.env.NODE_ENV === 'development',
          }
        : false,
    logger: logLevel,
    httpsOptions:
      sslKey && sslCert
        ? {
            key: sslKey ? fs.readFileSync(sslKey) : undefined,
            cert: sslCert ? fs.readFileSync(sslCert) : undefined,
          }
        : undefined,
  });

  app.disable('x-powered-by');

  // Express accepts 100 KiB by default: less than a large configuration
  const limit = Math.floor(maxRequestSize() * 1024 * 1024);
  app.useBodyParser('json', { limit });
  app.useBodyParser('urlencoded', { limit, extended: true });
  app.use(securityHeaders);

  // Needed to read the IP address of the client when Tower is behind a proxy
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy) {
    app.set(
      'trust proxy',
      /^\d+$/.test(trustProxy)
        ? Number(trustProxy)
        : trustProxy === 'true' || trustProxy,
    );
  }

  app.useGlobalPipes(new ValidationPipe());
  app.useGlobalFilters(
    new LoggedExceptionFilter(app.get(HttpAdapterHost).httpAdapter),
  );

  // Configure Swagger documentation, it is not public in production by default
  if (
    process.env.NODE_ENV !== 'production' ||
    process.env.ENABLE_SWAGGER === 'true'
  ) {
    const config = new DocumentBuilder()
      .setTitle('Tower Configuration Server')
      .setDescription("Tower Configuration Server's API Specification")
      .setVersion('1.0')
      .addBasicAuth()
      .addBearerAuth({
        type: 'http',
        in: 'header',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      })
      .build();
    const document = SwaggerModule.createDocument(app, config);
    app.use('/explorer', policy(EXPLORER_POLICY));
    SwaggerModule.setup('explorer', app, document, {
      swaggerOptions: {
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
      },
    });
  }

  // Configure a static file serving for the production environment
  if (process.env.NODE_ENV === 'production') {
    app.use(
      history({
        // Browser redirects to authentication endpoints must reach Nest.
        // GET /sso/callback itself remains a client-side route.
        rewrites: [
          {
            from: /^\/sso\/(?:login|[^/]+\/(?:login|callback))$/,
            to: ({ request }) => request.url,
          },
        ],
        htmlAcceptHeaders: ['text/html', 'application/xhtml+xml'],
      }),
    );
    app.use(
      '/',
      express.static(join(__dirname, '..', 'client'), {
        // Only the files of the UI: the rest keeps the policy of the API
        setHeaders: (res) =>
          res.setHeader('Content-Security-Policy', UI_POLICY),
      }),
    );
  }

  // Finish current requests before stopping. Without useProcessExit, Tower would
  // not stop in a container, where it is the process number 1
  app.enableShutdownHooks([], { useProcessExit: true });

  // Start the server with a configured port and host
  await app.listen(
    process.env.PORT ? process.env.PORT : 3000,
    process.env.HOST ? process.env.HOST : '::1',
  );
  logger.log(`Tower is running on: ${await app.getUrl()}`);
}

// Last resort, by default an unhandled rejection stops the process
process.on('unhandledRejection', (reason) => {
  new Logger('Tower').error(`Unhandled rejection: ${errorForLog(reason)}`);
});

bootstrap().catch((e) => {
  new Logger('Tower').error(errorForLog(e));
  process.exit(1);
});
