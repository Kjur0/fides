import type { NextConfig } from "next"
import createNextIntlPlugin from "next-intl/plugin"
import { execSync } from "node:child_process"

function resolveBuildHash(): string {
  const envSha =
    process.env.NEXT_PUBLIC_BUILD_HASH ||
    process.env.SOURCE_VERSION ||
    process.env.GITHUB_SHA ||
    process.env.VERCEL_GIT_COMMIT_SHA

  if (envSha) return envSha.trim().slice(0, 12)

  try {
    return execSync("git rev-parse --short=12 HEAD", {
      stdio: ["ignore", "pipe", "ignore"],
    })
      .toString()
      .trim()
  } catch {
    return "untracked"
  }
}

const withNextIntl = createNextIntlPlugin("./i18n/request.ts")

const nextConfig: NextConfig = {
  typedRoutes: true,
  experimental: {
    typedEnv: true,
  },
  env: {
    NEXT_PUBLIC_BUILD_HASH: resolveBuildHash(),
  },
}

export default withNextIntl(nextConfig)
