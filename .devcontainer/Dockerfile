# 前端开发容器：pnpm 基础镜像自带 pnpm，但没有 Node 运行时，这里装进镜像
FROM ghcr.io/bare-devcontainer/pnpm:12-trixie

USER root
RUN mkdir -p /workspaces && chown dev:dev /workspaces
USER dev

ENV PATH="/home/dev/.local/share/pnpm/bin:$PATH"

RUN pnpm env use --global 22
