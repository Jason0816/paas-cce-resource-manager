# ── 构建阶段 ──
FROM node:18-alpine AS build

WORKDIR /app

# 使用华为云 npm 镜像加速
RUN npm config set registry https://mirrors.huaweicloud.com/repository/npm/

COPY package.json ./
RUN npm install --legacy-peer-deps

COPY . .
RUN npm run build

# ── 运行阶段 ──
# 使用本地已有 alpine 镜像 + 手动安装 nginx（离线兼容）
FROM alpine:latest

RUN apk add --no-cache nginx && \
    mkdir -p /run/nginx /usr/share/nginx/html

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/http.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
