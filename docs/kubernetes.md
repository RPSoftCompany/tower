# Running Tower on Kubernetes

Tower runs from the Docker image `rpsofttower/tower`. Its settings are
environment variables (`backend/.env_template` lists them); keep
`DATABASE_URL` and `TOWER_MASTER_KEY` in a Secret. MongoDB must be a replica
set.

## Health endpoints

None of them needs signing in. Each answers `{"status":"ok"}` with 200, or
503 with the reason.

| Endpoint | 200 when | Use it for |
|---|---|---|
| `GET /health/live` | the process answers | `livenessProbe` |
| `GET /health/ready` | Tower is connected to the database and is not stopping | `readinessProbe` |
| `GET /health` | Tower is connected to the database | the health check of the Docker image; kept as it was |

- **Liveness does not check the database.** When MongoDB cannot be reached,
  restarting Tower does not help: the instances only stop receiving requests
  (readiness), and receive them again once the database is back.
- **Tower listens only once it has started**: after it has loaded and checked
  the keys and prepared the password index, which takes longer on a large
  database. Give it a `startupProbe`, so that liveness does not stop it
  meanwhile.
- **When Tower is stopping** (SIGTERM), `/health/ready` answers 503 until it
  stops listening, and Tower removes its heartbeat from the database. That
  takes well under a second, too short for a probe to notice: what keeps
  requests from a stopping pod is the `preStop` pause below. Kubernetes
  removes the pod from the Service at the same time as it starts stopping
  it, and the pause lets that happen before Tower stops listening.

## Example

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: tower
spec:
  replicas: 2
  selector:
    matchLabels:
      app: tower
  template:
    metadata:
      labels:
        app: tower
    spec:
      terminationGracePeriodSeconds: 30
      containers:
        - name: tower
          image: rpsofttower/tower:4.0.0
          ports:
            - name: http
              containerPort: 3000
          env:
            - name: HOST
              value: 0.0.0.0
            - name: PORT
              value: "3000"
          envFrom:
            # DATABASE_URL, TOWER_MASTER_KEY and the other settings
            - secretRef:
                name: tower
          startupProbe:
            httpGet:
              path: /health/live
              port: http
            periodSeconds: 5
            # Up to 5 minutes to start
            failureThreshold: 60
          livenessProbe:
            httpGet:
              path: /health/live
              port: http
            periodSeconds: 10
            timeoutSeconds: 5
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: /health/ready
              port: http
            periodSeconds: 5
            timeoutSeconds: 5
            failureThreshold: 2
          lifecycle:
            preStop:
              # Lets the Service stop sending requests before Tower stops
              sleep:
                seconds: 5
```

- With `SSL_KEY_PATH` and `SSL_CERT_PATH` set, Tower answers only HTTPS: add
  `scheme: HTTPS` to every `httpGet`. Kubernetes does not check the
  certificate of a probe.
- `lifecycle.preStop.sleep` needs Kubernetes 1.30 or later; before that, use
  `exec: { command: ["sleep", "5"] }`.
- The Docker image's own `HEALTHCHECK` is not used by Kubernetes.

## Changing the keys

`tower-keys` changes the keyring only while no instance of Tower runs
([tower-keys.md](tower-keys.md)). Scale the Deployment to 0 first, and wait
until its pods are gone:

```sh
kubectl scale deployment/tower --replicas=0
kubectl wait --for=delete pod -l app=tower --timeout=120s
```

Run `tower-keys` as a Job or a one-off pod with the same image and Secret
(`command: ["node", "dist/cli/keys.js", "status"]`), update the Secret with
the master key it says, then scale the Deployment back. While a command runs,
a pod of Tower that starts anyway refuses to start, and stays in
CrashLoopBackOff until the command has ended.
