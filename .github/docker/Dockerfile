FROM caddy:2-alpine AS caddy

FROM node:22-alpine

RUN apk add --no-cache tini ca-certificates tzdata \
  && mkdir -p /srv/www /srv/app/worker /etc/caddy /data \
  && chown -R node:node /srv /data

COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
COPY .github/docker/Caddyfile /etc/caddy/Caddyfile

COPY --chown=node:node index.html manifest.webmanifest version.json *.js *.css *.png LICENSE THIRD-PARTY-LICENSES.txt /srv/www/
COPY --chown=node:node worker/*.js /srv/app/worker/
COPY --chown=node:node .github/docker/worker-server.mjs /srv/app/worker-server.mjs
COPY .github/docker/prepare-web.mjs /tmp/prepare-web.mjs

RUN node /tmp/prepare-web.mjs /srv/www \
  && rm -f /tmp/prepare-web.mjs \
  && chown -R node:node /srv/www \
  && XDG_DATA_HOME=/tmp/caddy-data XDG_CONFIG_HOME=/tmp/caddy-config SITE_ADDRESS=:8080 caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile \
  && rm -rf /tmp/caddy-data /tmp/caddy-config

ENV NODE_ENV=production \
    DATA_DIR=/data \
    SITE_ADDRESS=:8080 \
    HTTP_PORT=8080 \
    HTTPS_PORT=8443

USER node
WORKDIR /srv/app

EXPOSE 8080 8443

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e 'Promise.all([fetch("http://127.0.0.1:3000/healthz"),fetch("http://127.0.0.1:"+(process.env.HTTP_PORT||8080)+"/healthz",{redirect:"manual"})]).then(([a,b])=>process.exit(a.ok&&(b.ok||b.status===308)?0:1)).catch(()=>process.exit(1))'

ENTRYPOINT ["/sbin/tini", "--", "node", "--no-warnings=ExperimentalWarning", "/srv/app/worker-server.mjs", "--with-caddy"]
