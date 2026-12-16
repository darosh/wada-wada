#!/bin/sh
# Certificates for serving the dev server to other devices of the local network
# (`vp run dev:lan`), kept in `.cert/`. Devices are told once to trust `ca.crt`.
# The CA may only vouch for `.local` names and private addresses, so trusting it
# does not let its key pass for any site of the internet.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .cert
chmod 700 .cert

host="$(scutil --get LocalHostName 2>/dev/null || hostname -s).local"
ip="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
names="DNS:$host,DNS:localhost,IP:127.0.0.1${ip:+,IP:$ip}"

if [ ! -f .cert/ca.crt ]; then
  cat > .cert/ca.cnf <<CNF
[req]
distinguished_name = dn
prompt = no
x509_extensions = ca
[dn]
CN = wada-wada dev CA
[ca]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
subjectKeyIdentifier = hash
nameConstraints = critical,@permitted
[permitted]
permitted;DNS.1 = local
permitted;DNS.2 = localhost
permitted;IP.1 = 127.0.0.0/255.0.0.0
permitted;IP.2 = 10.0.0.0/255.0.0.0
permitted;IP.3 = 172.16.0.0/255.240.0.0
permitted;IP.4 = 192.168.0.0/255.255.0.0
CNF
  openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 825 -config .cert/ca.cnf \
    -keyout .cert/ca.key -out .cert/ca.crt 2>/dev/null
  echo "New CA: .cert/ca.crt"
fi

# made again each time: the address of the machine changes
cat > .cert/server.cnf <<CNF
basicConstraints = CA:FALSE
keyUsage = critical,digitalSignature,keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = $names
CNF
openssl req -newkey rsa:2048 -nodes -subj "/CN=$host" -keyout .cert/server.key -out .cert/server.csr 2>/dev/null
openssl x509 -req -in .cert/server.csr -CA .cert/ca.crt -CAkey .cert/ca.key -CAcreateserial \
  -sha256 -days 397 -extfile .cert/server.cnf -out .cert/server.crt 2>/dev/null
openssl verify -CAfile .cert/ca.crt .cert/server.crt >/dev/null

echo "Open on the other device: https://$host:5173/${ip:+ or https://$ip:5173/}"
