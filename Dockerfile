# 记账本前端运行镜像
# 基础镜像与 .devcontainer/Dockerfile 保持一致；该镜像自带 pnpm，Node 由 pnpm 安装在用户目录。
FROM ghcr.io/bare-devcontainer/pnpm:12-trixie

USER root
RUN mkdir -p /app && chown dev:dev /app
USER dev

ENV PATH="/home/dev/.local/share/pnpm/bin:$PATH"

# Node 22，版本与开发容器一致
RUN pnpm env use --global 22

WORKDIR /app

# 先只拷贝依赖清单，源码变动时复用依赖层
# pnpm-workspace.yaml 里放着构建脚本白名单与最小发布间隔例外，安装前必须先就位
COPY --chown=dev:dev package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY --chown=dev:dev . .

EXPOSE 5173

# 练习演示用的开发服务器；监听地址与端口在 vite.config.ts 中固定为 0.0.0.0:5173
CMD ["pnpm", "run", "dev"]
