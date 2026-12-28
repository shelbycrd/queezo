FROM node:24-alpine AS build
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM nginx:1.28-alpine AS gateway
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx/queezo-routes.conf /etc/nginx/queezo-routes.conf
COPY nginx/security-headers.conf /etc/nginx/queezo-security-headers.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/

FROM gateway AS production
ENV NGINX_ENVSUBST_FILTER=^QUEEZO_DOMAIN$
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx/production.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=755 nginx/19-validate-production.envsh /docker-entrypoint.d/19-validate-production.envsh

FROM gateway AS runtime
