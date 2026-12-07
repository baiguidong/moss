ARG BASE_IMAGE=alpine:3.22
FROM ${BASE_IMAGE}

ARG MOSS_VERSION=dev

LABEL org.opencontainers.image.title="Moss Server" \
      org.opencontainers.image.description="Moss Server container image" \
      org.opencontainers.image.version="$MOSS_VERSION"

RUN apk add --no-cache bash ca-certificates coreutils curl jq tini tzdata

COPY dist/server-image/moss-server /opt/moss
COPY docker/server/entrypoint.sh /usr/local/bin/moss-server-entrypoint

RUN chmod +x /usr/local/bin/moss-server-entrypoint \
  && test -x /opt/moss/app/bin/moss-server

ENV PATH="/opt/moss/app/bin:${PATH}" \
    MOSS_IMAGE_VERSION="$MOSS_VERSION" \
    MOSS_SERVER_HOME=/var/lib/moss-server \
    MOSS_SERVER_ASSET_ROOT=/var/lib/moss-server/container-app \
    MOSS_HOME=/var/lib/moss-server \
    MOSS_CONFIG_DIR=/var/lib/moss-server \
    MOSS_SERVER_CONFIG=/var/lib/moss-server/server.json \
    MOSS_HIDE_BOOTSTRAP_SECRETS=1

WORKDIR /opt/moss/app
EXPOSE 43127 43128 9443

ENTRYPOINT ["/usr/local/bin/moss-server-entrypoint"]
CMD ["server"]
