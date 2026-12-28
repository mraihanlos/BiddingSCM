import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDatePartsToDisplay, parseDisplayDateToParts } from '../utils/calculations';

interface DateFieldWithCalendarProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (nextValue: string) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export const DateFieldWithCalendar: React.FC<DateFieldWithCalendarProps> = ({
  id,
  label,
  value,
  placeholder,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const selectedParts = useMemo(() => parseDisplayDateToParts(value), [value]);

  const today = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  }, []);

  const [viewYear, setViewYear] = useState<number>(selectedParts?.year ?? today.year);
  const [viewMonth, setViewMonth] = useState<number>(selectedParts?.month ?? today.month);

  // Sync displayed calendar month/year whenever the popover opens
  const handleToggleCalendar = () => {
    if (!open) {
      const base = parseDisplayDateToParts(value) ?? today;
      setViewYear(base.year);
      setViewMonth(base.month);
    }
    setOpen((prev) => !prev);
  };

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const yearOptions = useMemo(() => {
    const center = viewYear;
    const years: number[] = [];
    for (let y = center - 5; y <= center + 5; y++) {
      years.push(y);
    }
    return years;
  }, [viewYear]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    onChange(formatDatePartsToDisplay(viewYear, viewMonth, day));
    setOpen(false);
  };

  const handleSelectToday = () => {
    onChange(formatDatePartsToDisplay(today.year, today.month, today.day));
    setViewYear(today.year);
    setViewMonth(today.month);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative flex-1 flex items-center gap-1 min-w-0">
      <input
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="bid-sheet-cell-input py-0.5 text-xs text-slate-900 flex-1 min-w-0"
      />
      <button
        type="button"
        onClick={handleToggleCalendar}
        aria-label={`Open ${label} calendar`}
        aria-expanded={open}
        title={`Pick ${label} from calendar`}
        className={`no-print p-1 rounded-sm transition-colors shrink-0 ${
          open
            ? 'bg-blue-100 text-blue-800'
            : 'text-slate-500 hover:text-blue-700 hover:bg-blue-50'
        }`}
      >
        <Calendar className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={`${label} calendar picker`}
          className="no-print absolute right-0 top-full mt-1.5 z-40 w-64 bg-white border border-slate-300 rounded-md shadow-lg p-2.5 font-sans text-xs text-slate-900"
        >
          {/* Month & Year Navigation */}
          <div className="flex items-center justify-between gap-1 mb-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-sm"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1">
              <select
                aria-label="Select month"
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="px-1.5 py-0.5 text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-sm focus:outline-none focus:border-blue-600"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Select year"
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="px-1.5 py-0.5 text-xs font-num font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-sm focus:outline-none focus:border-blue-600"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-sm"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 text-center text-[10px] font-semibold text-slate-500 mb-1">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-0.5">
                {wd}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {calendarCells.map((cell, idx) => {
              if (cell.day === null) {
                return <div key={`empty-${idx}`} className="h-7" />;
              }
              const isSelected =
                selectedParts?.year === viewYear &&
                selectedParts?.month === viewMonth &&
                selectedParts?.day === cell.day;
              const isToday =
                today.year === viewYear &&
                today.month === viewMonth &&
                today.day === cell.day;
              const fullLabel = formatDatePartsToDisplay(viewYear, viewMonth, cell.day);

              return (
                <button
                  key={cell.day}
                  type="button"
                  onClick={() => handleSelectDay(cell.day!)}
                  aria-label={fullLabel}
                  aria-pressed={isSelected}
                  className={`h-7 w-full rounded-sm text-[11px] font-num transition-colors ${
                    isSelected
                      ? 'bg-blue-700 text-white font-bold'
                      : isToday
                        ? 'border border-blue-500 text-blue-800 font-semibold hover:bg-blue-50'
                        : 'text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Footer Shortcuts */}
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <button
              type="button"
              onClick={handleSelectToday}
              className="font-semibold text-blue-700 hover:text-blue-900 px-1.5 py-0.5 rounded-sm hover:bg-blue-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded-sm hover:bg-slate-100"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
