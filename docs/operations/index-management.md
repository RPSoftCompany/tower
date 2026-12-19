# MongoDB index management

Tower keeps query indexes additive and reconciles hierarchy-dependent indexes
against the ordered base models. The reconciliation catalog and lease are
internal metadata collections named `_towerIndexCatalog` and
`_towerIndexLeases`; they do not contain configuration values or credentials.

## Ownership and cleanup

Tower never decides ownership from an index name or naming prefix. It may
automatically remove only an obsolete index whose exact collection, name,
ordered key specification, relevant options and ownership record all match a
Tower-managed dynamic definition. Static, unique, TTL, administrator-created,
unknown and unadopted indexes are preserved. An equivalent existing index can
satisfy a desired query without Tower claiming ownership of it.

On an upgrade, existing 4.x dynamic indexes are not adopted automatically.
They continue to satisfy queries when equivalent, including after a base is
removed. This can leave stale legacy indexes until an administrator reviews
and explicitly adopts them. Adoption is only permission for a future
reconciliation to prune an obsolete index; it does not delete the index at
adoption time.

## Inventory, dry-run, and adoption

Build the backend, then run these commands from the backend directory with the
intended `DATABASE_URL`:

```sh
npm run build
node dist/cli/indexes.js inventory
node dist/cli/indexes.js inventory --dry-run
```

Both inventory modes are read-only. The dry-run reports desired index
creation, exact catalog-owned prune candidates, conflicts, and legacy
candidates that remain unowned. Review it against the actual deployment and a
recent database backup. Do not rehearse these commands against production.

To preview adoption, supply the exact collection, name, ordered key JSON, and
relevant options JSON. For example:

```sh
node dist/cli/indexes.js adopt \
  --collection configuration \
  --name '__metadata.Region_1' \
  --key-json '{"__metadata.Region":1}' \
  --options-json '{}'
```

The preview confirms whether the definition is currently required and whether
it would become eligible for removal later. After a separate operator review,
repeat with `--approve`. The CLI re-reads the live index and refuses a changed
definition; unique and TTL indexes cannot be adopted. The command records the
exact legacy signature but does not delete anything. A later successful base
change or Tower restart may prune it if it is obsolete and still exactly
matches its catalog record. Never use an adoption command as a combined
adopt-and-delete operation.

## Startup and base-model changes

Static indexes are created additively. At startup, Tower reconciles the
required dynamic set under a renewable MongoDB lease. Concurrent instances
wait for the lease; a holder that stops renewing loses permission to issue
subsequent destructive operations. `/health/live` remains a process-liveness
check. `/health/ready` stays unavailable until required reconciliation
succeeds. An obsolete unadopted legacy index does not prevent readiness if
desired query indexes are available.

Base-model changes wait for reconciliation. If the base-model record has
already committed but index work fails, the API reports
`baseModelSaved: true` and `reconciliationComplete: false`; it does not imply a
rollback. Correct the reported index conflict or resource issue, then retry by
restarting Tower or applying a subsequent base-model change. Required indexes
are built and verified before Tower prunes any obsolete owned index. A failed
replacement build leaves prior indexes intact.

If MongoDB's per-collection index limit prevents a required replacement,
Tower preserves the previous indexes and reports the failed collection/index.
Use the read-only inventory and dry-run to identify index pressure. An
administrator must independently review and remove or consolidate a truly
redundant administrator-owned index, preserving every unique, TTL, security,
and integrity index, then retry reconciliation. Tower never deletes an
unknown index as automatic remediation.

## Backup, rollback, and resource considerations

Take a coordinated MongoDB backup before upgrading and preserve the existing
`TOWER_MASTER_KEY` with that backup. The index catalog contains only
management metadata, but index DDL can consume database CPU, memory, temporary
disk space, and write capacity. Schedule large hierarchy changes with
headroom and monitor MongoDB while indexes build.

Rolling back application binaries does not remove catalog-owned indexes or
catalog records. The 4.0.4 application ignores the private catalog but may
continue using compatible dynamic indexes. Do not manually delete catalog
metadata or indexes as a rollback shortcut. Restore the coordinated database
backup and the matching master key if a database rollback is required.

See the [Tower 4.1 release-readiness follow-up](/performance-4.1-release-readiness-followup)
for tested lifecycle behavior and outstanding verification gates.
