const paths = {
  left: 'M19 21v-8a5 5 0 0 0-5-5H4m5-5L4 8l5 5',
  right: 'M5 21v-8a5 5 0 0 1 5-5h10m-5-5 5 5-5 5',
  straight: 'M12 21V3m-7 7 7-7 7 7',
  uturn: 'M19 21V10a7 7 0 0 0-14 0v7m-4-4 4 4 4-4',
  arrive: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  pause: 'M8 5v14m8-14v14',
  audio: 'M3 9h4l5-5v16l-5-5H3zM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12',
  muted: 'M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5',
  garage: 'M2 21V8l10-5 10 5v13M6 21V10h12v11M6 14h12M6 18h12',
  controls: 'M3 6h3m4 0h11m-18 6h11m4 0h3M3 18h6m4 0h8M8 4v4m8 2v4m-5 2v4',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2',
  wallet: 'M20 10V6H5a2 2 0 0 1 0-4h12v4M3 4v14a2 2 0 0 0 2 2h15v-5m1-5h-5a2.5 2.5 0 0 0 0 5h5z',
  close: 'M5 5l14 14M5 19 19 5',
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-linejoin="round"
      stroke-linecap="round"
      stroke-width={name === 'pause' ? 4 : 2.2}
    >
      <path d={paths[name]} />
    </svg>
  );
}
