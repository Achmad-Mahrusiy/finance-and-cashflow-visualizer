import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

// Plus Jakarta Sans dibuat untuk identitas kota Jakarta, cocok untuk produk berbahasa Indonesia,
// dan angkanya tetap jelas saat ditampilkan tabular.
const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Arus Kas: catatan keuangan dari struk dan mutasi",
  description: "Foto struk atau impor CSV mutasi rekening, lalu lihat ke mana uangmu pergi setiap bulan.",
};

// Pasang tema sebelum render pertama supaya tidak berkedip putih di mode gelap.
const themeScript = `try{var t=localStorage.getItem("theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className={`${jakarta.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
