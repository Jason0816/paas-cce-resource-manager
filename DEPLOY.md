# 数据生产资源管理 - 部署文档

## 系统架构

```
用户浏览器 → Nginx(前端静态资源 + /api反向代理) → FastAPI后端 → SQLite数据库
```

## 方式一：Docker 部署

### 前置条件

- Docker 20.10+
- Docker Compose V2+

### 1. 环境变量配置

在项目根目录创建 `.env` 文件：

```env
HUAWEI_AK=你的华为云AK
HUAWEI_SK=你的华为云SK
HUAWEI_PROJECT_ID=你的华为云项目ID（可选）
```

### 2. 构建与启动

```bash
# 在项目根目录执行
docker compose up -d --build
```

服务启动后：
- 前端：http://localhost
- 后端API：http://localhost:8000
- API文档：http://localhost:8000/docs

### 3. 数据持久化

Docker Compose 使用命名卷 `backend-data` 持久化后端数据（SQLite数据库文件）。

查看数据卷位置：
```bash
docker volume inspect codearts_backend-data
```

### 4. 常用操作

```bash
# 查看日志
docker compose logs -f

# 重启服务
docker compose restart

# 停止服务
docker compose down

# 停止并删除数据
docker compose down -v
```

### 5. 单独构建镜像

```bash
# 构建后端镜像
docker build -t dprm-backend:latest ./backend

# 构建前端镜像
docker build -t dprm-frontend:latest ./frontend

# 手动运行
docker run -d --name backend -p 8000:8000 -v dprm-data:/app dprm-backend:latest
docker run -d --name frontend -p 80:80 dprm-frontend:latest
```

> 注意：单独运行时，前端 nginx.conf 中的 `proxy_pass http://backend:8000` 需改为后端实际地址，或使用 `--link` 关联容器。

---

## 方式二：Kubernetes 部署

### 前置条件

- Kubernetes 1.20+
- kubectl 已配置集群访问
- 集群已安装 Ingress Controller（如 nginx-ingress）

### 1. 构建并推送镜像

```bash
# 构建后端镜像（替换 <registry> 为你的镜像仓库地址）
docker build -t <registry>/dprm-backend:latest ./backend
docker push <registry>/dprm-backend:latest

# 构建前端镜像
docker build -t <registry>/dprm-frontend:latest ./frontend
docker push <registry>/dprm-frontend:latest
```

### 2. 更新镜像地址

编辑 `k8s/backend.yaml` 和 `k8s/frontend.yaml`，将 `image: dprm-backend:latest` 和 `image: dprm-frontend:latest` 替换为实际镜像仓库地址：

```yaml
image: <registry>/dprm-backend:latest
image: <registry>/dprm-frontend:latest
```

### 3. 配置密钥

编辑 `k8s/infra.yaml` 中的 Secret，填入华为云凭证：

```yaml
stringData:
  huawei-ak: "你的AK"
  huawei-sk: "你的SK"
  huawei-project-id: "你的项目ID"
```

### 4. 部署

```bash
# 创建基础设施（PVC + Secret + Ingress）
kubectl apply -f k8s/infra.yaml

# 部署后端
kubectl apply -f k8s/backend.yaml

# 部署前端
kubectl apply -f k8s/frontend.yaml
```

### 5. 验证

```bash
# 查看Pod状态
kubectl get pods -l app=dprm-backend
kubectl get pods -l app=dprm-frontend

# 查看服务
kubectl get svc

# 查看Ingress
kubectl get ingress

# 查看后端日志
kubectl logs -f deployment/dprm-backend
```

### 6. 访问服务

- 集群内访问：`http://dprm-frontend`（前端）、`http://dprm-backend:8000`（后端）
- 集群外访问：通过 Ingress 暴露的地址（取决于 Ingress Controller 配置）

若使用 NodePort 方式临时访问：
```bash
kubectl patch svc dprm-frontend -p '{"spec":{"type":"NodePort"}}'
kubectl get svc dprm-frontend  # 查看分配的 NodePort
# 访问 http://<节点IP>:<NodePort>
```

### 7. 卸载

```bash
kubectl delete -f k8s/backend.yaml
kubectl delete -f k8s/frontend.yaml
kubectl delete -f k8s/infra.yaml
```

---

## 配置说明

### 后端环境变量

| 变量 | 说明 | 默认值 |
|------|------|--------|
| `HUAWEI_AK` | 华为云 Access Key | 空 |
| `HUAWEI_SK` | 华为云 Secret Key | 空 |
| `HUAWEI_PROJECT_ID` | 华为云项目ID | 空 |

### 数据库

默认使用 SQLite，数据库文件为 `backend/cce_manager.db`。

Docker 部署时通过卷挂载持久化；K8s 部署时通过 PVC 持久化。

如需切换为 PostgreSQL，修改 `backend/config.py` 中的 `DATABASE_URL`：

```python
DATABASE_URL = "postgresql://user:password@host:5432/dbname"
```

并在 `requirements.txt` 中添加 `psycopg2-binary`。

### 前端 Nginx 配置

`frontend/nginx.conf` 中 `/api/` 路径反向代理到后端：

```nginx
location /api/ {
    proxy_pass http://backend:8000;
    ...
}
```

- Docker Compose 部署：`backend` 为容器服务名，自动解析
- K8s 部署：由 Ingress 路由，Nginx 配置中 `backend` 需替换为后端 Service 名称，或通过 Ingress 统一入口

---

## 文件清单

| 文件 | 说明 |
|------|------|
| `backend/Dockerfile` | 后端Docker镜像构建 |
| `frontend/Dockerfile` | 前端Docker镜像构建（含Nginx） |
| `frontend/nginx.conf` | 前端Nginx配置（含API反向代理） |
| `docker-compose.yml` | Docker Compose编排文件 |
| `k8s/backend.yaml` | 后端K8s Deployment + Service |
| `k8s/frontend.yaml` | 前端K8s Deployment + Service |
| `k8s/infra.yaml` | K8s基础设施（PVC + Secret + Ingress） |
| `DEPLOY.md` | 本部署文档 |
