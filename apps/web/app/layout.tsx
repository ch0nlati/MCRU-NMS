import type { Metadata } from "next";
import "./globals.css";
import "@xyflow/react/dist/style.css";

export const metadata: Metadata = {
  title: "MCRU-NMS",
  description: "ระบบบริหารจัดการเครือข่าย มหาวิทยาลัยราชภัฏหมู่บ้านจอมบึง",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
