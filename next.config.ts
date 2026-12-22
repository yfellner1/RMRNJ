import type { NextConfig } from "next";

const config: NextConfig = {
  experimental: {
    // Attachments are uploaded one file per request through a server action.
    serverActions: { bodySizeLimit: "5mb" },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default config;
