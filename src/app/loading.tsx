import React from 'react';

export default function Loading() {
  return (
    <div className="flex-1 min-h-[50vh] flex flex-col items-center justify-center p-6 animate-in fade-in duration-150">
      <div className="relative flex items-center justify-center">
        {/* Subtle glowing pulse */}
        <div className="absolute w-12 h-12 rounded-full bg-blue-500/15 animate-ping" />
        {/* Modern spinning ring */}
        <div className="w-10 h-10 rounded-full border-[3px] border-slate-200 border-t-blue-600 animate-spin" />
      </div>
      <p className="mt-4 text-xs font-semibold text-slate-400 tracking-wider uppercase">
        Loading...
      </p>
    </div>
  );
}
