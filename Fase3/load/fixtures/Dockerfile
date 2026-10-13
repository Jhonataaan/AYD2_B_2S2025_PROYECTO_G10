FROM node:24-alpine

RUN apk add --no-cache postgresql17-client
WORKDIR /app
COPY Fase3/load/fixtures /app/fixtures
RUN mkdir -p /app/runs && chown -R node:node /app/runs
USER node

ENV LOAD_DB_MODE=url \
    LOAD_RUNS_DIR=/app/runs \
    LOAD_PSQL_BIN=psql
ENTRYPOINT ["/bin/sh", "/app/fixtures/run-cloud.sh"]
