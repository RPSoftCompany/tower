/* eslint-disable @typescript-eslint/no-require-imports */
const NodeEnvironment = require('jest-environment-node').TestEnvironment;

class TowerTestEnvironment extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    this.suitePath = context.testPath;
    this.mongoMonitor = null;
    this.connectionsBefore = null;
  }

  async setup() {
    await super.setup();

    if (process.env.DATABASE_URL) {
      const { MongoClient } = require('mongodb');
      this.mongoMonitor = new MongoClient(process.env.DATABASE_URL, {
        maxPoolSize: 1,
      });
      await this.mongoMonitor.connect();
      this.connectionsBefore = await this.connectionStatus();
      console.log(
        `[mongo-connections] ${this.suitePath} before=${this.connectionsBefore.current} rejected=${this.connectionsBefore.rejected}`,
      );
    }
  }

  async connectionStatus() {
    const { connections } = await this.mongoMonitor
      .db('admin')
      .command({ serverStatus: 1 });
    return {
      current: connections.current,
      rejected: connections.rejected,
    };
  }

  async teardown() {
    await this.global.__towerWaitForBackgroundTasks?.();

    const modules = this.global.__towerTestingModules ?? [];
    this.global.__towerTestingModules = [];

    for (const module of modules.reverse()) {
      await module.close();
    }

    if (this.mongoMonitor) {
      const after = await this.connectionStatus();
      console.log(
        `[mongo-connections] ${this.suitePath} after=${after.current} rejected=${after.rejected} delta=${after.current - this.connectionsBefore.current}`,
      );
      await this.mongoMonitor.close();
    }

    await super.teardown();
  }
}

module.exports = TowerTestEnvironment;
