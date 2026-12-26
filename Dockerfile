FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY . .
ARG VITE_GLYTEONE_LOGIN_URL=
ARG VITE_BOOKS_APP_URL=
ARG VITE_UPGRADES_URL=
ARG VITE_API_BASE_URL=/api
ENV VITE_GLYTEONE_LOGIN_URL=$VITE_GLYTEONE_LOGIN_URL
ENV VITE_BOOKS_APP_URL=$VITE_BOOKS_APP_URL
ENV VITE_UPGRADES_URL=$VITE_UPGRADES_URL
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
ARG API_UPSTREAM=erp-stack-api:8000
USER root
COPY --chown=101:101 --from=build /app/dist /usr/share/nginx/html
RUN printf 'server {\n  listen 8080;\n  gzip on;\n  gzip_vary on;\n  gzip_comp_level 5;\n  gzip_min_length 1024;\n  gzip_types text/plain text/css application/json application/javascript text/xml application/xml image/svg+xml;\n  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;\n  add_header X-Frame-Options "SAMEORIGIN" always;\n  add_header X-Content-Type-Options "nosniff" always;\n  add_header Referrer-Policy "strict-origin-when-cross-origin" always;\n  add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;\n  add_header Content-Security-Policy "frame-ancestors \x27self\x27;" always;\n  resolver 127.0.0.11 valid=30s ipv6=off;\n  set $api_upstream http://%s;\n  root /usr/share/nginx/html;\n  index index.html;\n  location /api/ {\n    proxy_pass $api_upstream;\n    proxy_set_header Host $host;\n    proxy_set_header X-Real-IP $remote_addr;\n    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n    proxy_set_header X-Forwarded-Proto $scheme;\n  }\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n' "$API_UPSTREAM" > /etc/nginx/conf.d/default.conf
USER 101
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
