'use client';

import { useState, useEffect, useRef } from 'react';
import { fetchParentChildren } from '@/lib/api';
import { useTranslation } from '@/lib/multilingual';
import { useDashboard } from '@/lib/DashboardContext';

interface ChildItem {
  student_id: number;
  full_name: string;
  class_name: string;
  section: string;
  roll_no?: string | null;
  admission_no?: string | null;
}

interface ChildSelectorProps {
  currentStudentId: number;
  onSelect: (id: number) => void;
  disabled?: boolean;
  parentId?: number;
}

// Display-only cleanup: preserve original API values and IDs for selection.
function cleanDisplayText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/TEST_/gi, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

export default function ChildSelector({
  currentStudentId,
  onSelect,
  disabled,
  parentId = 0,
}: ChildSelectorProps) {
  const [children, setChildren] = useState<ChildItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { language } = useDashboard();

  useEffect(() => {
    if (!parentId) {
      setLoading(false);
      return;
    }

    const loadChildren = async () => {
      setLoading(true);
      try {
        const data = await fetchParentChildren(parentId);
        setChildren(data ?? []);

        if (data?.length > 0 && !data.find((c: ChildItem) => c.student_id === currentStudentId)) {
          onSelect(data[0].student_id);
        }
      } catch (error) {
        console.error('[SGS] ChildSelector: failed to load children for parent', parentId, error);
      } finally {
        setLoading(false);
      }
    };

    loadChildren();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parentId]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  // Translate the cleaned display names while keeping student IDs and source data unchanged.
  const childNamesToTranslate = children.map(child => cleanDisplayText(child.full_name));
  const { displayed: translatedChildNames } = useTranslation(childNamesToTranslate, language);
  const { displayed: selectorTexts } = useTranslation([
    'Select Child',
    'Set',
    'in localStorage',
    'No children found (parent',
    'Roll No:',
    'Adm No:',
  ], language);

  const translatedNameByStudentId = new Map(
    children.map((child, index) => [
      child.student_id,
      translatedChildNames[index] ?? cleanDisplayText(child.full_name),
    ])
  );

  const displayChildName = (child: ChildItem) =>
    translatedNameByStudentId.get(child.student_id) ?? cleanDisplayText(child.full_name);

  if (loading) {
    return <div className="h-14 w-64 bg-white/10 animate-pulse rounded-2xl" />;
  }

  if (!parentId) {
    return (
      <div className="flex items-center gap-2 text-xs text-gray-400 font-medium px-3 py-2 bg-gray-50 rounded-full border border-gray-200">
        <span>👤</span>
        <span>{selectorTexts[1] ?? 'Set'} <code className="font-mono">sgs_parent_id</code> {selectorTexts[2] ?? 'in localStorage'}</span>
      </div>
    );
  }

  if (children.length === 0) {
    return (
      <div className="flex items-center gap-2 text-xs text-gray-400 font-medium px-3 py-2 bg-gray-50 rounded-full border border-gray-200">
        <span>👤</span>
        <span>{selectorTexts[3] ?? 'No children found (parent'} {parentId})</span>
      </div>
    );
  }

  const activeChild = children.find(c => c.student_id === currentStudentId) ?? children[0];
  const formatSubline = (child: ChildItem) => {
    const roll = (child.roll_no || child.admission_no || '').trim() || '—';
    const adm = (child.admission_no || '').trim() || '—';
    return `${selectorTexts[4] ?? 'Roll No:'} ${roll} • ${selectorTexts[5] ?? 'Adm No:'} ${adm}`;
  };

  return (
    <div ref={containerRef} className="relative flex flex-col min-w-0 flex-1 max-w-[360px]">
      <label className="text-xs font-semibold text-slate-400 mb-1 ml-1">{selectorTexts[0] ?? 'Select Child'}</label>
      <button
        type="button"
        disabled={disabled || loading}
        onClick={() => setOpen(prev => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex items-center gap-2.5 bg-white border border-gray-200 rounded-2xl px-3.5 py-2 shadow-sm min-w-0 text-left hover:border-orange-300 transition-colors disabled:opacity-50 cursor-pointer"
      >
        <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 font-bold shrink-0">
          {displayChildName(activeChild).charAt(0) || 'S'}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-gray-900 text-xs sm:text-sm font-bold truncate leading-tight">
            {displayChildName(activeChild)} &bull; {cleanDisplayText(activeChild.class_name)} {cleanDisplayText(activeChild.section)}
          </p>
          <p className="text-[11px] text-gray-500 font-medium truncate leading-tight mt-0.5">
            {formatSubline(activeChild)}
          </p>
        </div>
        <svg
          className={`w-4 h-4 text-gray-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-full mt-1.5 w-full min-w-[270px] bg-white border border-gray-200 rounded-2xl shadow-xl z-50 overflow-hidden py-1"
        >
          {children.map(child => {
            const isSelected = child.student_id === activeChild.student_id;
            return (
              <button
                key={child.student_id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onSelect(child.student_id);
                  setOpen(false);
                }}
                className={`w-full text-left flex items-center gap-2.5 px-3.5 py-2.5 transition-colors ${
                  isSelected ? 'bg-orange-50' : 'hover:bg-gray-50'
                }`}
              >
                <div className="w-7 h-7 rounded-full bg-orange-100 flex items-center justify-center text-orange-600 text-xs font-bold shrink-0">
                  {displayChildName(child).charAt(0) || 'S'}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-gray-900 text-xs sm:text-sm font-bold truncate leading-tight">
                    {displayChildName(child)} &bull; {cleanDisplayText(child.class_name)} {cleanDisplayText(child.section)}
                  </p>
                  <p className="text-[11px] text-gray-500 font-medium truncate leading-tight mt-0.5">
                    {formatSubline(child)}
                  </p>
                </div>
                {isSelected && (
                  <span className="text-orange-600 font-bold text-sm shrink-0">&#10003;</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
