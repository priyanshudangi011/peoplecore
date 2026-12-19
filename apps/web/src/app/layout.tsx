import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/Providers';

export const metadata: Metadata = {
  title: 'PeopleCore — Employee Lifecycle, Attendance, Leave & Payroll Platform',
  description:
    'Enterprise-grade synthetic HRMS with deterministic Decimal payroll, role-segregated security, workforce analytics, authorized RAG, and stateful HR agents.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
