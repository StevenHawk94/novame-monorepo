'use client';

import { useState } from 'react';
import GrowthTab from './_components/GrowthTab';
import OverviewTab from './_components/OverviewTab';
import RealUsersTab from './_components/RealUsersTab';
import MarketingTab from './_components/MarketingTab';
import BurrowContentTab from './_components/BurrowContentTab';
import ShopPricingTab from './_components/ShopPricingTab';
import ShopEventsTab from './_components/ShopEventsTab';
import ShopSalesTab from './_components/ShopSalesTab';
import SubscriptionRecoveryTab from './_components/SubscriptionRecoveryTab';

type TabId =
  | 'subscription-recovery'
  | 'overview'
  | 'growth'
  | 'real-users'
  | 'marketing'
  | 'burrow-content'
  | 'shop-pricing'
  | 'shop-events'
  | 'shop-sales';

const TABS: { id: TabId; icon: string; label: string }[] = [
  { id: 'overview', icon: '📊', label: 'Overview' },
  { id: 'growth', icon: '📈', label: 'Growth' },
  { id: 'real-users', icon: '👥', label: 'Real Users' },
  { id: 'marketing', icon: '📣', label: 'Marketing' },
  { id: 'burrow-content', icon: '🐰', label: 'Burrow Content' },
  { id: 'shop-pricing', icon: '🥕', label: 'Shop, Games & Gifts' },
  { id: 'shop-events', icon: '⭐', label: 'Limited Shop Events' },
  { id: 'shop-sales', icon: '🛍️', label: 'Shop Sales' },
  { id: 'subscription-recovery', icon: '🔐', label: 'Subscription recovery' },
];

/**
 * Admin dashboard — tab navigation + tab content router.
 *
 * Each tab renders its own component from ./_components/*Tab.tsx.
 * Tab state is in-memory (matches old Visdom behavior); refreshing
 * the page returns to Overview. To make tab state URL-persistent,
 * switch to nested routes (/admin/posts, /admin/cards, ...) — that's
 * a future refactor, not part of the migration.
 */
export default function AdminDashboard() {
  const [tab, setTab] = useState<TabId>('overview');

  return (
    <>
      <div className="bg-white -mx-4 px-4 mb-6 border-b">
        <div className="flex gap-1 overflow-x-auto pb-2 -mb-px">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                tab === t.id
                  ? 'bg-blue-100 text-blue-700'
                  : 'text-black hover:bg-gray-100'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'overview' && <OverviewTab />}
      {tab === 'growth' && <GrowthTab />}
      {tab === 'real-users' && <RealUsersTab />}
      {tab === 'marketing' && <MarketingTab />}
      {tab === 'burrow-content' && <BurrowContentTab />}
      {tab === 'shop-pricing' && <ShopPricingTab />}
      {tab === 'shop-events' && <ShopEventsTab />}
      {tab === 'shop-sales' && <ShopSalesTab />}
      {tab === 'subscription-recovery' && <SubscriptionRecoveryTab />}
    </>
  );
}
