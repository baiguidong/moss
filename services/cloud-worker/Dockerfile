FROM golang:1.25-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/moss-cloud-worker . \
 && CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/moss-web-gateway ./cmd/web-gateway

FROM alpine:3.22
COPY --from=build /out/ /usr/local/bin/
EXPOSE 9443 43128
ENTRYPOINT ["/usr/local/bin/moss-cloud-worker"]
