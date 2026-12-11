import React from 'react';
import { Phone, Mic } from 'lucide-react';

interface VoiceCallFloatingTriggerProps {
  onOpenCall: () => void;
}

export const VoiceCallFloatingTrigger: React.FC<VoiceCallFloatingTriggerProps> = ({ onOpenCall }) => {
  return (
    <aside
      aria-label="Multilingual Voice Consultation Helpline"
      className="fixed bottom-6 right-6 z-40"
    >
      <button
        type="button"
        onClick={onOpenCall}
        className="group flex items-center gap-3 px-4 py-3 rounded-full bg-[#0B132B] text-white border border-amber-400/30 shadow-lg hover:shadow-xl hover:border-amber-400/60 transition-all duration-200 cursor-pointer"
        aria-label="Start Voice Intake"
      >
        <div className="w-8 h-8 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
          <Phone className="w-4 h-4" />
        </div>

        <div className="flex flex-col text-left pr-1">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-white tracking-tight">
              Voice Consultation Intake
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
          </div>
          <span className="text-[10px] text-amber-300/90 font-medium">
            मराठी • हिन्दी • English
          </span>
        </div>
      </button>
    </aside>
  );
};
