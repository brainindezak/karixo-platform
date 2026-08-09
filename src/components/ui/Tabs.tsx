"use client";

import { useState } from "react";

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

  const handleChange = (tabId: string) => {
    setInternalTab(tabId);
    onChange?.(tabId);
  };

  return (
    <div>
      <div className="flex gap-1 p-1 bg-[#09090b] rounded-2xl border border-[#27272a] overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleChange(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium whitespace-nowrap
              transition-all duration-200 flex-shrink-0
              ${
                active === tab.id
                  ? "bg-[#3b82f6] text-white shadow-md"
                  : "text-[#a1a1aa] hover:text-[#fafafa] hover:bg-[#27272a]"
              }`}
          >
            {tab.icon}
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={`text-xs px-1.5 py-0.5 rounded-full ${
                  active === tab.id ? "bg-white/20" : "bg-[#27272a]"
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}
