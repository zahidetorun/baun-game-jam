const PATHS = {
  home: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z",
  calendar: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4",
  users:
    "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-3.500 2.900-5.500 6.500-5.500s6.500 2 6.500 5.500M16 4.500a3.500 3.500 0 0 1 0 6M18 14.800c2.200.700 3.500 2.500 3.500 5.200",
  school: "M12 4L2 9l10 5 10-5zM6 11.500V16c0 1.500 2.700 3 6 3s6-1.500 6-3v-4.500M22 9v5",
  mail: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3.500 6.500L12 13l8.500-6.500",
  history: "M4 12a8 8 0 1 0 2.500-5.800L4 8.500M4 4v4.500h4.500M12 8v4.500l3 2",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500c0-3.800 3.400-6 7.500-6s7.500 2.200 7.500 6",
  sun: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400",
  moon: "M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z",
  form: "M6 3h9l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14.500 3v4.500H19M8.500 12h7M8.500 16h5",
  book: "M12 6c-2.500-1.600-5.500-2-9-1.500v14c3.500-.500 6.500-.100 9 1.500 2.500-1.600 5.500-2 9-1.500v-14C17.500 4 14.500 4.400 12 6zM12 6v14",
  gamepad:
    "M7.500 7.500h9a5 5 0 0 1 5 5v2a3 3 0 0 1-5.500 1.700l-.500-.700h-7l-.500.700A3 3 0 0 1 2.500 14.500v-2a5 5 0 0 1 5-5zM8 10v3M6.500 11.500h3M15.500 10.500h.01M17.500 12.500h.01",
  trophy:
    "M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.500c0 3 1.500 4.500 3.700 4.500M16 6h3.500c0 3-1.500 4.500-3.700 4.500M12 14v4M8.500 20h7M10 20c0-1.200.800-2 2-2s2 .800 2 2",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4",
  clipboard: "M8 5H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-2M9 3h6v4H9zM9 13l2 2 4-4",
  wallet: "M4 7h15a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM4 7l12-3v3M16 13.500h4",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.500.400.500 1 .500 1.600h6c0-.600 0-1.200.500-1.600A6 6 0 0 0 12 3z",
  flag: "M5 21V4M5 4h13l-3 4.500L18 13H5",
  scale: "M12 4v16M7 20h10M5 7h14M5 7l-2.500 6h5zM19 7l-2.500 6h5z",
  image:
    "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM3.500 16l5-4.500 4 3.500 3-2.500 5 4M15.500 9.500h.01",
  award: "M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9 13l-1.500 8 4.500-2.500 4.500 2.500L15 13",
  megaphone: "M4 10v4h3l8 4V6L7 10zM18.500 9a4 4 0 0 1 0 6M7 14l1 6h2.500",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  chart: "M4 20h16M7 20v-7M12 20V5M17 20v-10",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500v-5M9 19.500v-5",
  archive: "M4 4h16v4H4zM5.500 8v12h13V8M10 12h4",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  logout: "M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9",
  arrow: "M9 6l6 6-6 6",
  check: "M5 12.500l4.500 4.500L19 7.500",
  pin: "M12 21s-7-6.200-7-11.500a7 7 0 0 1 14 0C19 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
} as const;
export type IconName = keyof typeof PATHS;

export const Icon = ({ name, className = "" }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={`icon ${className}`}>
    <path d={PATHS[name]} />
  </svg>
);
/** Marka işareti: piksellerden kurulmuş bir dağ ve tepesindeki bayrak. */
export const Mark = ({ className = "size-8" }: { className?: string }) => (
  <svg viewBox="0 0 9 9" aria-hidden="true" shapeRendering="crispEdges" className={`shrink-0 ${className}`}>
    <path fill="var(--surface)" d="M0 0h9v9H0z" />
    <path fill="var(--ink)" d="M4 3h1v1h1v1h1v1h1v2H1V6h1V5h1V4h1z" />
    <path fill="var(--surface)" d="M4 5h1v1H4zM3 6h1v1H3zM5 6h1v1H5z" />
    <path fill="var(--brand)" d="M4 1h1v2H4zM5 1h2v1H5z" />
  </svg>
);
