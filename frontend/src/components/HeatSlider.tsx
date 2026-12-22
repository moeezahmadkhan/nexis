import React from 'react';

type Props = {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  emphasized?: boolean;
  className?: string;
};

export default function HeatSlider({
  value,
  onChange,
  min = 0,
  max = 100,
  disabled,
  emphasized,
  className = '',
}: Props) {
  return (
    <div className={`w-full ${className}`}>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`heat-range w-full appearance-none outline-none
          ${disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}
          ${emphasized ? 'ring-2 ring-offset-1 ring-primary/50' : ''}
        `}
        aria-label="Score"
      />
      {/* Component-scoped styles for cross-browser range styling */}
      <style>{`
        .heat-range {
          height: 10px;
          border-radius: 9999px;
          background: linear-gradient(90deg,#ef4444 0%, #f59e0b 50%, #22c55e 100%);
        }
        /* WebKit track */
        .heat-range::-webkit-slider-runnable-track {
          height: 10px;
          border-radius: 9999px;
          background: linear-gradient(90deg,#ef4444 0%, #f59e0b 50%, #22c55e 100%);
        }
        /* WebKit thumb */
        .heat-range::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 18px;
          height: 18px;
          border-radius: 9999px;
          background: white;
          border: 2px solid rgba(0,0,0,0.08);
          box-shadow: 0 0 0 4px rgba(59,130,246,0.15);
          margin-top: -4px; /* center on 10px track */
        }
        /* Firefox track */
        .heat-range::-moz-range-track {
          height: 10px;
          border-radius: 9999px;
          background: linear-gradient(90deg,#ef4444 0%, #f59e0b 50%, #22c55e 100%);
        }
        /* Firefox thumb */
        .heat-range::-moz-range-thumb {
          width: 18px;
          height: 18px;
          border-radius: 9999px;
          background: white;
          border: 2px solid rgba(0,0,0,0.08);
          box-shadow: 0 0 0 4px rgba(59,130,246,0.15);
        }
      `}</style>
    </div>
  );
}
