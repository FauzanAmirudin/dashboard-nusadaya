import { networkInterfaces } from "node:os";
import type { NextConfig } from "next";

const nets = networkInterfaces();
const lanIps = [
	...(nets.en0 ?? []),
	...(nets.en1 ?? []),
	...Object.values(nets).flat(),
]
	.filter((n): n is NonNullable<typeof n> =>
		Boolean(n && n.family === "IPv4" && !n.internal),
	)
	.map((n) => n.address)
	.filter((ip, idx, arr) => arr.indexOf(ip) === idx);

const isDev = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
	allowedDevOrigins: [...lanIps, "*.local"],
	...(isDev && lanIps[0]
		? { env: { NEXT_PUBLIC_API_URL: `http://${lanIps[0]}:3001` } }
		: {}),
	typescript: {
		ignoreBuildErrors: true,
	},
	async redirects() {
		return [
			{
				source: "/",
				destination: "/login",
				permanent: false,
			},
		];
	},
	async rewrites() {
		return [
			{
				source: "/api/:path*",
				destination:
					process.env.NODE_ENV === "development"
						? "http://127.0.0.1:3001/:path*"
						: "http://api:3001/:path*",
			},
		];
	},
	experimental: {
		turbopackFileSystemCacheForDev: false,
		optimizePackageImports: [
			"lucide-react",
			"recharts",
			"@base-ui/react",
			"date-fns",
		],
	},
};

export default nextConfig;
