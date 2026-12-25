import type { Metadata } from 'next';
import './globals.css';
import AppShell from '@/components/layout/AppShell';
import NextTopLoader from 'nextjs-toploader';

export const metadata: Metadata = {
  title: 'Siddhi Stationery — Inventory & Billing Platform',
  description: 'Full-stack inventory management, POS billing, and custom stationery printing platform for Siddhi Stationery.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen w-full overflow-x-clip bg-slate-50 text-slate-900 flex flex-col antialiased">
        <NextTopLoader
          color="#2563eb"
          initialPosition={0.08}
          crawlSpeed={200}
          height={3}
          crawl={true}
          showSpinner={false}
          easing="ease"
          speed={200}
          shadow="0 0 10px #2563eb,0 0 5px #2563eb"
          zIndex={1600}
        />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
