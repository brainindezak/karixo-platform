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
        className="flex gap-1 overflow-x-auto rounded-2xl border border-border bg-surface-muted p-1"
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
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium
                transition-all duration-200
                ${
                  selected
                    ? "bg-accent text-white shadow-sm"
                    : "text-text-secondary hover:bg-surface-hover hover:text-text"
                }`}
            >
              {tab.icon}
              {tab.label}
              {tab.count !== undefined && (
                <span
                  className={`num-tabular rounded-full px-1.5 py-0.5 text-[11px] ${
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
