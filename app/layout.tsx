import type { Metadata, Viewport } from 'next';
import './globals.css';
import Navigation from './components/Navigation';
import ThemeScript from './components/ThemeScript';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: '日本語 App - Học tiếng Nhật',
};

// Allow pinch-zoom (accessibility); iOS input auto-zoom is prevented by 16px inputs in globals.css
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" data-theme="light" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-screen w-full text-gray-700">
        <Providers>
          <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:bg-white focus:text-indigo-600 focus:rounded-lg focus:shadow-lg focus:text-sm focus:font-bold">
            Bỏ qua điều hướng
          </a>
          <main id="main-content" className="max-w-4xl mx-auto px-2 sm:px-4 pb-20">
            {children}
          </main>
          <Navigation />
        </Providers>
      </body>
    </html>
  );
}
