import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

/** 這台電腦所有非內部的 IPv4 位址（例如 192.168.x.x） */
function lanIPv4Addresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((net) => net && net.family === "IPv4" && !net.internal)
    .map((net) => net!.address);
}

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // 開發模式（npm run dev）時允許同一個 Wi-Fi 的手機用區網 IP 連線。
  // 自動抓這台電腦目前的區網 IP（DHCP 換 IP 也不用改設定；只影響開發模式）。
  // 若 IP 沒被允許，手機開的頁面 JavaScript 會被擋，註冊、登入等表單就無法正常運作。
  allowedDevOrigins: lanIPv4Addresses(),
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
