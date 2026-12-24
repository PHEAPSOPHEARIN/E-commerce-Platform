import type { ReactNode } from 'react';
import { Inter, Lora, Noto_Sans_Khmer } from 'next/font/google';
import { Footer, Header } from './chrome';
import { Provider } from './lib';
import './globals.css';

const sans = Inter({ subsets: ['latin'], variable: '--sans' });
const serif = Lora({ subsets: ['latin'], variable: '--serif' });
const khmer = Noto_Sans_Khmer({ subsets: ['khmer'], variable: '--khmer' });

export const metadata = { title: 'Viva — Live Better', description: 'Elevate your everyday' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="km" className={`${sans.variable} ${serif.variable} ${khmer.variable}`}>
      <body suppressHydrationWarning>
        <Provider>
          <Header />
          <main>{children}</main>
          <Footer />
        </Provider>
      </body>
    </html>
  );
}
