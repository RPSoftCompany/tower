curl --fail-with-body --silent --show-error \
  --header "Authorization: Bearer $TOWER_TOKEN" \
  "$TOWER_URL/v1/json/PROD/eu-west/billing-api?version=1"
