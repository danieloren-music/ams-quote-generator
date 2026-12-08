import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import './globals.css';

export const metadata: Metadata = {
  title: 'AMS RFQ',
  description: 'ניהול רכש והצעות מחיר',
  icons: {
    icon: [{ url: '/ams-logo.jpg', type: 'image/jpeg' }],
    shortcut: ['/ams-logo.jpg'],
    apple: [{ url: '/ams-logo.jpg', type: 'image/jpeg' }],
  },
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const darkMode = cookieStore.get('ams-theme')?.value === 'dark';

  return (
    <html lang="he" dir="rtl" className={darkMode ? 'dark' : undefined} suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body className="font-sans">{children}</body>
    </html>
  );
}
