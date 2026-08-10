"use client";

import { useId, useState } from "react";

interface Tab {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

interface TabsProps {
  tabs: Tab[];
  activeTab?: string;
  onChange?: (tabId: string) => void;
  children: React.ReactNode;
}

export function Tabs({ tabs, activeTab: controlledTab, onChange, children }: TabsProps) {
  const [internalTab, setInternalTab] = useState(tabs[0]?.id || "");
  const active = controlledTab ?? internalTab;
  const panelId = useId();

  const handleChange = (tabId: string) => {
    setInternalTab(tabId);
    onChange?.(tabId);
  };

  return (
    <div>
      <div
        role="tablist"
        aria-label="فیلترها"
        className="flex gap-1 p-1 bg-bg rounded-2xl border border-border overflow-x-auto"
      >
        {tabs.map((tab) => {
          const selected = active === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              id={`${panelId}-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={panelId}
              onClick={() => handleChange(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap
                transition-all duration-200 flex-shrink-0
                ${
                  selected
                    ? "bg-accent text-white shadow-md"
                    : "text-text-secondary hover:text-text hover:bg-surface-hover"
                }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full ${
                    selected ? "bg-white/20" : "bg-surface-hover"
                  }`}
                >
                  {tab.count.toLocaleString("fa-IR")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div id={panelId} role="tabpanel" className="mt-4">
        {children}
      </div>
    </div>
  );
}
