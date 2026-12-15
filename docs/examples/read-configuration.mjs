// Reads the configuration of billing-api when the application starts
const response = await fetch(
  `${process.env.TOWER_URL}/v1/json/PROD/eu-west/billing-api`,
  {
    headers: { Authorization: `Bearer ${process.env.TOWER_TOKEN}` },
    signal: AbortSignal.timeout(10_000),
  },
);

if (!response.ok) {
  // Without its configuration, the application does not start
  throw new Error(`Tower answered ${response.status}: ${await response.text()}`);
}

const config = await response.json();

// Never log the whole configuration: it contains db.password
console.log(
  `Port ${config['http.port']}, log level ${config['log.level']}, ` +
    `metrics ${config['metrics.enabled'] ? 'on' : 'off'}`,
);
