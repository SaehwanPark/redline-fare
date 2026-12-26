export function Cup({ filled = true }: { filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden="true"
    >
      <path d="M6.5 5H2.7c0 4.1 1.3 6.4 5.7 6.8M17.5 5h3.8c0 4.1-1.3 6.4-5.7 6.8M12 14v5m-5 2h10m-8-1 3-2 3 2" />
      <path d="M6 3h12c0 7.4-2.1 11.5-6 11.5S6 10.4 6 3Z" fill={filled ? 'currentColor' : 'none'} />
    </svg>
  );
}
