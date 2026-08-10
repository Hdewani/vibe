import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Vibe — Shop by Intent. Not by Platform.',
  description:
    'Tell Vibe what you are trying to accomplish and it searches real Indian shopping sources for you — real products, real prices, real links.',
  openGraph: {
    title: 'Vibe — Shop by Intent. Not by Platform.',
    description: 'An AI shopping copilot that searches across Indian commerce sources so you do not have to.',
    type: 'website',
  },
};

export const viewport: Viewport = {
  themeColor: '#fbfaf8',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
