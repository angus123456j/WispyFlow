/** Current WhispyFlow status-pill wave (baseline). */
export function CurrentSvgWave({ active = true }: { active?: boolean }) {
  return (
    <svg className="current-wave" width="51" height="16" viewBox="0 0 51 16" aria-hidden>
      <defs>
        <clipPath id="waveclip-lab">
          <rect x="0" y="0" width="51" height="16" />
        </clipPath>
      </defs>
      <style>{`
        .current-wave .wavepath {
          fill: none;
          stroke: ${active ? '#D04EEA' : '#D9D5CC'};
          stroke-width: 1.5;
          stroke-linecap: round;
        }
        .current-wave .wavemover {
          animation: ${active ? 'lab-flow 0.9s linear infinite' : 'none'};
        }
        @keyframes lab-flow {
          from { transform: translateX(0); }
          to { transform: translateX(-17px); }
        }
      `}</style>
      <g clipPath="url(#waveclip-lab)">
        <g className="wavemover">
          <path
            className="wavepath"
            d="M0 8 Q 4.25 1 8.5 8 T 17 8 T 25.5 8 T 34 8 T 42.5 8 T 51 8 T 59.5 8 T 68 8 T 76.5 8 T 85 8"
          />
        </g>
      </g>
    </svg>
  )
}
