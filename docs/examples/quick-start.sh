docker network create tower
docker run -d --name tower-mongo --network tower mongo:8 --replSet rs0
until docker exec tower-mongo mongosh --quiet --eval 'db.runCommand({ ping: 1 })' >/dev/null 2>&1; do sleep 1; done
docker exec tower-mongo mongosh --quiet --eval \
  'rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "tower-mongo:27017" }] })'

# Generate the master key and keep it safe: without it the data cannot be read
umask 077
openssl rand -base64 32 > tower-master-key

docker run -d --name tower --network tower -p 127.0.0.1:3000:3000 \
  -e DATABASE_URL="mongodb://tower-mongo:27017/tower?replicaSet=rs0" \
  -e TOWER_MASTER_KEY="$(cat tower-master-key)" \
  rpsofttower/tower:4.0.0

# The password of the user admin is printed once, at the first start
docker logs tower
