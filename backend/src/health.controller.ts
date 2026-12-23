import {
  Controller,
  Get,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiTags } from '@nestjs/swagger';
import { Connection, ConnectionStates } from 'mongoose';
import { ConfigurationsService } from './modules/configurations/configurations.service';

/**
 * Health of Tower, for Docker and for the probes of Kubernetes
 * (docs/kubernetes.md). None of these needs signing in.
 */
@ApiTags('Health')
@Controller('health')
export class HealthController implements OnModuleDestroy {
  // Set when Tower is stopping: it takes no new work from then on
  private stopping = false;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    private readonly configurations: ConfigurationsService,
  ) {}

  /**
   * Called first when Tower is stopping, while it still answers requests
   */
  onModuleDestroy() {
    this.stopping = true;
  }

  /**
   * Does Tower work and is it connected to the database (the health check
   * of the Docker image)
   */
  @Get()
  check() {
    if (this.connection.readyState !== ConnectionStates.connected) {
      throw new ServiceUnavailableException('Database is not available');
    }

    return { status: 'ok' };
  }

  /**
   * Liveness: the process answers. Nothing else is checked, so that a
   * database that cannot be reached does not restart every instance.
   */
  @Get('live')
  live() {
    return { status: 'ok' };
  }

  /**
   * Readiness: Tower can serve requests, connected to the database and not
   * stopping
   */
  @Get('ready')
  ready() {
    if (this.stopping) {
      throw new ServiceUnavailableException('Tower is stopping');
    }
    if (!this.configurations.isIndexReconciliationReady()) {
      throw new ServiceUnavailableException({
        status: 'not-ready',
        reason: 'Database index reconciliation is in progress or failed',
        reconciliationFailure: this.configurations.indexReconciliationFailure(),
      });
    }
    return this.check();
  }
}
