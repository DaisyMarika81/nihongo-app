'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from '@/lib/theme';

// Bottom nav is kept to 3 links + theme toggle; other pages are reached from the home page.
const tabs = [
  { href: '/', match: '/', label: 'Home', icon: '🏠' },
  { href: '/schedule', match: '/schedule', label: 'Lịch học', icon: '📅' },
  { href: '/quiz?mode=import', match: '/quiz', label: 'TN Kanji', icon: '✍️' },
];

export default function Navigation() {
  const pathname = usePathname();
  const { theme, toggle } = useTheme();

  if (pathname === '/login') return null;

  return (
    <nav className="fixed bottom-0 left-0 right-0 bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border-t border-gray-200 dark:border-gray-700 shadow-lg z-50">
      <div className="flex justify-around items-center h-16">
        {tabs.map((tab) => {
          const active = tab.match === '/'
            ? pathname === '/'
            : pathname === tab.match || pathname.startsWith(tab.match + '/');
          return (
            <Link key={tab.href} href={tab.href}
              className={`flex flex-col items-center gap-0.5 px-1 md:px-2 py-1 text-xs rounded-lg transition-all ${active ? 'text-rose-600 dark:text-rose-400 scale-105 md:scale-110' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'}`}>
              <span className="text-xl">{tab.icon}</span>
              <span className="font-medium whitespace-nowrap max-[380px]:text-[0.6875rem]">{tab.label}</span>
            </Link>
          );
        })}
        <button onClick={toggle} className="flex flex-col items-center gap-0.5 px-1 md:px-2 py-1 text-xs text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300">
          <span className="text-xl">{theme === 'light' ? '🌙' : '☀️'}</span>
          <span className="font-medium whitespace-nowrap max-[380px]:text-[0.6875rem]">{theme === 'light' ? 'Tối' : 'Sáng'}</span>
        </button>
      </div>
    </nav>
  );
}
