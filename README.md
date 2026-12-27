This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## 部署

推送到 GitHub 后，`.github/workflows/deploy-frontend.yml` 会自动构建 Docker 镜像，并上传到服务器。

### 1. 配置 GitHub

在仓库 Settings 中配置：

| 名称 | 类型 | 说明 |
| --- | --- | --- |
| `HOST` | Variable | 服务器地址 |
| `USERNAME` | Variable | SSH 用户名 |
| `PACKAGE` | Variable | 服务器上存放镜像包的目录，例如 `/home/cx/packages` |
| `PASSWORD` | Secret | SSH 密码 |

工作流会生成镜像包 `rili-<提交时间UTC>.tar.gz`，例如 `rili-20261227T203734Z.tar.gz`，并复制到 `$PACKAGE` 目录。包文件名使用提交时间，镜像标签仍是 `rili:<commit-sha>`。

在 [Actions](https://github.com/xc/yj-rili/actions) 中查看 **Build and deploy frontend** 是否成功。

### 2. 在服务器上加载镜像

```bash
cd /home/cx/packages
gunzip -c rili-20261227T203734Z.tar.gz | docker load
docker images rili
```

`docker load` 会显示镜像标签，后续启动时使用该标签。

### 3. 启动 MySQL 容器

应用只读取 `DATABASE_URL`。容器内的 `127.0.0.1` 指向应用容器自身，不能用来连接 MySQL。请把 MySQL 和应用放到同一个 Docker 网络，并用 MySQL 容器名作为主机名。

```bash
docker network create rili

docker run -d \
  --name rili-mysql \
  --network rili \
  --restart unless-stopped \
  -e MYSQL_DATABASE=rili \
  -e MYSQL_USER=rili \
  -e MYSQL_PASSWORD=your-db-password \
  -e MYSQL_ROOT_PASSWORD=your-root-password \
  -v rili-mysql-data:/var/lib/mysql \
  mysql:8.4
```

如果 MySQL 容器已经在运行，把它加入同一网络即可：

```bash
docker network connect rili <mysql-container-name>
```

`DATABASE_URL` 格式：

```text
mysql://USER:PASSWORD@<mysql-container-name>:3306/DATABASE
```

端口使用网络内部的 `3306`。数据库名、用户名和密码必须与 MySQL 容器中的配置一致。首次部署前需要先导入数据库结构和数据。

### 4. 启动应用容器

```bash
docker run -d \
  --name rili \
  --network rili \
  --restart unless-stopped \
  -p 3000:3000 \
  -e DATABASE_URL="mysql://rili:your-db-password@rili-mysql:3306/rili" \
  -e JWT_SECRET="your-jwt-secret" \
  -e CheckSystemURL="http://host.docker.internal:2000" \
  -e VideoDir="public/video" \
  -e VideoPrefix="http://YOUR_HOST:3000/video" \
  -v /path/to/videos:/app/public/video \
  rili:<commit-sha>
```

环境变量说明：

| 变量 | 必需 | 说明 |
| --- | --- | --- |
| `DATABASE_URL` | 是 | MySQL 连接串 |
| `JWT_SECRET` | 是 | 登录令牌密钥 |
| `CheckSystemURL` | 否 | 检测服务地址，默认 `http://localhost:2000` |
| `VideoDir` | 是 | 视频目录，容器内工作目录为 `/app` |
| `VideoPrefix` | 否 | 视频访问前缀，默认 `http://localhost:3000/video` |

视频目录需要挂载到容器中，镜像本身不包含 `public/video`。容器以用户 `nextjs`（uid 1001）运行，挂载目录需要对该用户可读。

启动后访问 `http://<服务器>:3000`。

当前镜像只启动 Web 应用（`node server.js`），不会启动同步进程 `npm run sync`。

### 5. 更新版本

新的镜像包上传后：

```bash
docker stop rili
docker rm rili
gunzip -c rili-<新的UTC时间>.tar.gz | docker load
```

然后用新的 `rili:<commit-sha>` 标签重新执行第 4 步的 `docker run`。MySQL 容器和数据卷可以继续保留。
