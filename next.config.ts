import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  devIndicators: false,
  agentRules: false,
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer"],
  // Vercel işlevlerine yalnızca izlenen dosyalar girer; yazı tipleri ve logo çalışma anında yoldan okunur.
  outputFileTracingIncludes: {
    "/**": [
      "./public/baun-logo.*",
      "./node_modules/@expo-google-fonts/space-grotesk/700Bold/*.ttf",
      "./node_modules/@expo-google-fonts/inter/{400Regular,600SemiBold}/*.ttf",
    ],
  },
  // Transkript en fazla 10 MB; fazlası form alanları içindir.
  experimental: { serverActions: { bodySizeLimit: "11mb" }, proxyClientMaxBodySize: "11mb" },
};
export default config;
