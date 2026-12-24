const PATHS = {
  dashboard: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  box: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  users: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c0-3.500 3-5.500 6.500-5.500s6.500 2 6.500 5.500M16 4.500a3.500 3.500 0 0 1 0 6.500M18 15c2.200.6 3.500 2.400 3.500 5',
  tag: 'M3 12V3h9l9 9-9 9zM7.500 7.500h.01',
  badge: 'M12 3l2.500 2.200 3.300-.2.600 3.300 2.600 2-1.600 2.900.8 3.200-3.100 1.200-1.600 2.900L12 19l-3.500 1.500-1.600-2.900-3.100-1.200.8-3.200L3 10.300l2.600-2 .6-3.300 3.300.2z',
  percent: 'M6 18L18 6M7.500 9a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3ZM16.500 18a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3Z',
  shield: 'M12 3l8 3v5c0 5-3.400 8.600-8 10-4.600-1.400-8-5-8-10V6z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  moon: 'M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500Z',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19',
  calendar: 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
  download: 'M12 3v12M8 11l4 4 4-4M4 17v4h16v-4',
  plus: 'M12 5v14M5 12h14',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6',
  filter: 'M3 5h18l-7 8v6l-4-2v-4z',
  sort: 'M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  money: 'M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  store: 'M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-6h6v6',
  logout: 'M10 4H4v16h6M15 8l4 4-4 4M19 12H9',
  user: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM4 21c0-4 3.6-6 8-6s8 2 8 6',
  heart: 'M12 20S3 14.5 3 8.8C3 6 5 4 7.6 4c2 0 3.5 1.1 4.4 2.7C12.9 5.1 14.400 4 16.4 4 19 4 21 6 21 8.800 21 14.500 12 20 12 20Z',
  cart: 'M3 4h2.500l2.200 11h10.600L21 7H6.500M9 20h.01M17 20h.01',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l5 5',
  menu: 'M4 7h16M4 12h16M4 17h16',
  truck: 'M2 6h11v10H2zM13 10h5l3 3v3h-8M6 19a2 2 0 1 0 0-.01M17 19a2 2 0 1 0 0-.01',
  returns: 'M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  support: 'M4 14v-2a8 8 0 0 1 16 0v2M4 13h3v6H4zM17 13h3v6h-3zM20 19c0 2-3 2.500-6 2.500',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: keyof typeof PATHS; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name]} />
    </svg>
  );
}
