import type { NextConfig } from "next"

const nextConfig = {
  output: "export",
  reactStrictMode: true,
  poweredByHeader: false,
  // 첫 방문자가 대부분이라 스타일을 문서에 넣어 왕복을 줄인다(압축 시 약 15KB).
  experimental: { inlineCss: true },
  turbopack: {
    root: process.cwd(),
  },
} satisfies NextConfig

export default nextConfig
