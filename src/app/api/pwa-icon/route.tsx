import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const size = Math.min(Math.max(parseInt(searchParams.get("size") ?? "192", 10), 16), 1024);
  const maskable = searchParams.get("maskable") === "1";

  // Maskable icons pad to 75% of safe zone so the logo fits within the center 80%
  const logoScale = maskable ? 0.48 : 0.62;
  const logoWidth = Math.round(size * logoScale);
  const logoHeight = Math.round(logoWidth * 544 / 589);
  const radius = maskable ? 0 : Math.round(size * 0.22);

  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          background: "#800000",
          borderRadius: radius,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg width={logoWidth} height={logoHeight} viewBox="0 0 589 544">
          <path
            d="M255.213 519.149L381.213 15.1493C383.439 6.24595 391.438 0 400.616 0H460.922C525.979 0 573.715 61.1389 557.937 124.254L471.937 468.254C460.807 512.77 420.809 544 374.922 544H274.616C261.604 544 252.057 531.772 255.213 519.149Z"
            fill="white"
          />
          <path
            d="M124.102 47.8468L132.033 15.2694C134.214 6.3076 142.242 0 151.465 0H314.297C327.258 0 336.795 12.138 333.73 24.7306L301.717 156.231C299.536 165.192 291.508 171.5 282.285 171.5H221.265C156.462 171.5 108.774 110.81 124.102 47.8468Z"
            fill="white"
          />
          <path
            d="M32.1493 419.077L68.1788 279.077C79.5511 234.887 119.394 204 165.023 204H265.701C278.77 204 288.327 216.329 285.07 228.985L207.864 528.985C205.59 537.823 197.621 544 188.495 544H128.994C63.6513 544 15.8639 482.357 32.1493 419.077Z"
            fill="white"
          />
        </svg>
      </div>
    ),
    { width: size, height: size }
  );
}
