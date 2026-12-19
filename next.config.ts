import type { NextConfig } from "next"

const nextConfig = {
  output: "export",
  reactStrictMode: true,
  poweredByHeader: false,
  // 외부 스타일을 기다리느라 첫 화면이 늦게 그려지는 일을 막는다. 대신 문서가 압축 기준 약 45KB 커진다.
  experimental: { inlineCss: true },
  turbopack: {
    root: process.cwd(),
  },
} satisfies NextConfig

export default nextConfig
