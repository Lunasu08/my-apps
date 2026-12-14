import React, { useState } from 'react';
import { FileCheck2, Lock, Receipt } from 'lucide-react';
import { mn } from '@/src/i18n/mn';
import { Card } from '@/src/components/ui/Card';

type LegalTab = 'terms' | 'privacy' | 'billing';

export function ParentLegalScreen() {
  const [activeTab, setActiveTab] = useState<LegalTab>('terms');

  const tabs: { id: LegalTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'terms',
      label: mn.legal.tabTerms,
      icon: <FileCheck2 className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'privacy',
      label: mn.legal.tabPrivacy,
      icon: <Lock className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'billing',
      label: mn.legal.tabBilling,
      icon: <Receipt className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  const sections =
    activeTab === 'terms'
      ? mn.legal.termsSections
      : activeTab === 'privacy'
        ? mn.legal.privacySections
        : mn.legal.billingSections;

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-slate-100">
          {mn.legal.title}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          {mn.legal.subtitle}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {mn.legal.lastUpdated}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-pressed={isActive}
              className={[
                'min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors cursor-pointer',
                isActive
                  ? 'bg-teal-700 text-white dark:bg-teal-500 dark:text-slate-950'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800',
              ].join(' ')}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <Card className="p-5 sm:p-6 space-y-5">
        {sections.map((sec) => (
          <section key={sec.heading} className="space-y-1.5">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
              {sec.heading}
            </h2>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {sec.body}
            </p>
          </section>
        ))}
      </Card>
    </div>
  );
}
