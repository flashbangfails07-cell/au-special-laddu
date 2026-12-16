import {X} from 'lucide-react';
import {POLICY_CONTENT} from '../data/defaultCatalog';
import type {PolicyKey} from '../types';

interface PolicyModalProps {
  policyKey: PolicyKey | null;
  onClose: () => void;
}

export function PolicyModal({policyKey, onClose}: PolicyModalProps) {
  if (!policyKey) return null;
  const content = POLICY_CONTENT[policyKey];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="policy-modal-title"
    >
      <div className="bg-[#FCFBF7] border border-[#EAE1C8] rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-[#EAE1C8] px-6 py-4 flex items-center justify-between">
          <div>
            <h2 id="policy-modal-title" className="font-display text-xl font-semibold text-[#0F3D2E]">
              {content.title}
            </h2>
            <p className="text-xs text-[#546A5E]">Last updated {content.updatedAt}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close policy"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#354B40] hover:bg-[#F5F0E1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {content.sections.map((sec) => (
            <section key={sec.heading}>
              <h3 className="font-display text-base font-semibold text-[#0F3D2E] mb-1.5">
                {sec.heading}
              </h3>
              <p className="text-sm text-[#4A5D52] leading-relaxed">{sec.body}</p>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
