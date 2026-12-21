import Image from 'next/image';
import { LanguageToggle } from '@/components/shared/LanguageToggle';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { AuthMainWrapper } from '@/components/layout/AuthMainWrapper';
import Link from 'next/link';


interface AuthLayoutProps {
    children: React.ReactNode;
}

export default async function AuthLayout({ children }: AuthLayoutProps) {

    return (
        <div className="min-h-screen bg-[var(--color-bg)] flex flex-col">
            <header className="px-page-x py-4 flex items-center justify-between">
                <Link href="/" className="flex items-center gap-3">
                    <Image src="/images/kridha_logo_nav.png" alt="Kridha" width={36} height={36} />
                    <span className="text-h5 font-bold text-kridha-primary">Kridha</span>
                </Link>
                <div className="flex gap-2">
                    <LanguageToggle />
                    <ThemeToggle />
                </div>
            </header>

            <main className="flex-1 flex items-center justify-center px-page-x py-6 sm:py-8">
                <AuthMainWrapper>{children}</AuthMainWrapper>
            </main>

            <div className="pb-6 text-center text-label-sm text-[var(--color-text-muted)]">
                किराना का भरोसेमंद साथी · UP के लिए
            </div>
        </div>
    );
}