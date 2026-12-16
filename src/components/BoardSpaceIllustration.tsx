import type { BoardSpaceConfig } from '../types/monopoly';

interface BoardSpaceIllustrationProps {
  space: BoardSpaceConfig;
  size?: number;
  className?: string;
}

export function BoardSpaceIllustration({
  space,
  size = 24,
  className = '',
}: BoardSpaceIllustrationProps) {
  const s = size;

  switch (space.id) {
    // ── Corners ──────────────────────────────────────────────────────────────
    case 'space_00_go':
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="16" cy="14" r="9.5" fill="#10B981" fillOpacity="0.16" stroke="#059669" strokeWidth="1.6" />
          <ellipse cx="16" cy="14" rx="4.2" ry="9.5" stroke="#059669" strokeWidth="1.3" />
          <path d="M7 14h18" stroke="#059669" strokeWidth="1.3" />
          <path d="M23 26H9m0 0 3.5-3.2M9 26l3.5 3.2" stroke="#DC2626" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'space_10_jail':
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <rect x="5" y="5" width="22" height="22" rx="3" fill="#F59E0B" fillOpacity="0.24" stroke="#B45309" strokeWidth="1.8" />
          <path d="M10.5 5v22M16 5v22M21.5 5v22" stroke="#78350F" strokeWidth="2" />
          <circle cx="16" cy="14" r="3" fill="#92400E" />
          <path d="M11.5 22c.8-2.4 2.4-3.6 4.5-3.6s3.7 1.2 4.5 3.6" fill="#92400E" />
        </svg>
      );

    case 'space_20_free_parking':
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M6 19l2.4-6.2A2.5 2.5 0 0 1 10.7 11h10.6a2.5 2.5 0 0 1 2.3 1.8L26 19H6Z" fill="#EF4444" />
          <rect x="4.5" y="18" width="23" height="5.5" rx="2.2" fill="#DC2626" />
          <path d="M9.5 17.5l1.3-4h10.4l1.3 4H9.5Z" fill="#FEE2E2" />
          <circle cx="10" cy="24.5" r="2.6" fill="#1E293B" stroke="#FFFFFF" strokeWidth="1.1" />
          <circle cx="22" cy="24.5" r="2.6" fill="#1E293B" stroke="#FFFFFF" strokeWidth="1.1" />
        </svg>
      );

    case 'space_30_go_to_jail':
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 4l9 3.6v7.2c0 5.8-3.8 10.7-9 12.7-5.2-2-9-6.9-9-12.7V7.6L16 4Z" fill="#2563EB" fillOpacity="0.2" stroke="#1D4ED8" strokeWidth="1.8" />
          <path d="M16 9l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6L16 9Z" fill="#F59E0B" />
        </svg>
      );

    // ── Brown Group ──────────────────────────────────────────────────────────
    case 'space_01_tokyo': // Mt Fuji & Torii Gate
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M3 24l9.5-13h7L29 24H3Z" fill="#3B82F6" />
          <path d="M12.5 11h7l2.2 3-2.5-1-2 1.2-2-1.2-2.5 1-2.2-3Z" fill="#FFFFFF" />
          <path d="M9.5 20.5h13M11 23h10M12.5 20.5V27M19.5 20.5V27" stroke="#DC2626" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    case 'space_03_seoul': // N Seoul Tower
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 3v6" stroke="#DC2626" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="10.5" y="9" width="11" height="4.5" rx="2" fill="#0284C7" />
          <rect x="12" y="10.4" width="8" height="1.5" rx="0.7" fill="#BAE6FD" />
          <path d="M14.3 13.5h3.4l.8 11.5h-5l.8-11.5Z" fill="#64748B" />
          <path d="M5 26c3-3 6-4 11-4s8 1 11 4H5Z" fill="#16A34A" />
        </svg>
      );

    // ── Light Blue Group ─────────────────────────────────────────────────────
    case 'space_06_shanghai': // Oriental Pearl Tower
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 3v20" stroke="#E11D48" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 20l-5.5 7M16 20l5.5 7" stroke="#64748B" strokeWidth="2" strokeLinecap="round" />
          <circle cx="16" cy="10.5" r="2.8" fill="#F43F5E" />
          <circle cx="16" cy="19" r="4.2" fill="#EC4899" stroke="#BE123C" strokeWidth="1.2" />
        </svg>
      );

    case 'space_08_taipei': // Taipei 101
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 2.5v4" stroke="#0EA5E9" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12.5 9.5h7l-.9-3h-5.2l-.9 3Z" fill="#0284C7" />
          <path d="M11.5 14h9l-.9-4h-7.2l-.9 4Z" fill="#0EA5E9" />
          <path d="M11 18.5h10l-.9-4h-8.2l-.9 4Z" fill="#0284C7" />
          <path d="M10.5 23h11l-.9-4h-9.2l-.9 4Z" fill="#0EA5E9" />
          <rect x="10" y="23" width="12" height="4.5" rx="0.8" fill="#0369A1" />
        </svg>
      );

    case 'space_09_sydney': // Opera House Sails
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M4 22c1-7 5-12 9.5-14-1 5-1 9.5 0 14H4Z" fill="#F8FAFC" stroke="#475569" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M11.5 22c1.5-8 5.8-13.5 11-15.5-1.2 5.5-1.2 10.5 0 15.5h-11Z" fill="#FFFFFF" stroke="#334155" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M20 22c1.4-5.2 4.2-8.5 7.5-10-.8 3.6-.8 6.8 0 10H20Z" fill="#E2E8F0" stroke="#475569" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M3 24.5c3-1.2 5-1.2 8 0s5 1.2 8 0 5-1.2 8 0" stroke="#0284C7" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    // ── Purple Group ─────────────────────────────────────────────────────────
    case 'space_11_djakarta': // Monas (National Monument)
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 3.5c1.2 1.8 1.5 3.3 0 4.5-1.5-1.2-1.2-2.7 0-4.5Z" fill="#F59E0B" />
          <path d="M14.2 8.5h3.6l.6 11h-4.8l.6-11Z" fill="#E2E8F0" stroke="#64748B" strokeWidth="1.1" />
          <path d="M10.5 19.5h11l-1.5 3.5h-8l-1.5-3.5Z" fill="#CBD5E1" stroke="#475569" strokeWidth="1.2" />
          <rect x="7.5" y="23" width="17" height="4" rx="1" fill="#94A3B8" />
        </svg>
      );

    case 'space_13_mumbai': // Gateway of India
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <rect x="5" y="12" width="22" height="14" rx="1.5" fill="#FDE68A" stroke="#B45309" strokeWidth="1.3" />
          <path d="M12.5 8h7l1 4h-9l1-4Z" fill="#F59E0B" stroke="#B45309" strokeWidth="1.1" />
          <circle cx="8" cy="10.5" r="2" fill="#F59E0B" />
          <circle cx="24" cy="10.5" r="2" fill="#F59E0B" />
          <path d="M12.5 26v-6.5a3.5 3.5 0 0 1 7 0V26" fill="#92400E" />
          <path d="M7.2 26v-4a1.3 1.3 0 0 1 2.6 0v4M22.2 26v-4a1.3 1.3 0 0 1 2.6 0v4" fill="#B45309" />
        </svg>
      );

    case 'space_14_dubai': // Burj Khalifa
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 2.5v24" stroke="#0EA5E9" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M14 9h4v18h-4V9Z" fill="#38BDF8" />
          <path d="M12 14.5h8V27h-8V14.5Z" fill="#0284C7" />
          <path d="M9.5 20h13v7h-13v-7Z" fill="#0369A1" />
        </svg>
      );

    // ── Orange Group ─────────────────────────────────────────────────────────
    case 'space_16_cairo': // Pyramids & Sun
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="23" cy="8.5" r="3.5" fill="#F59E0B" />
          <path d="M3 25L12.5 9 22 25H3Z" fill="#D97706" />
          <path d="M12.5 9L22 25h-6.5L12.5 9Z" fill="#B45309" />
          <path d="M16 25l6.5-10.5L29 25H16Z" fill="#FBBF24" />
          <path d="M2 25.5h28" stroke="#92400E" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'space_18_istanbul': // Mosque Domes & Minarets
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <rect x="5" y="9" width="2.4" height="17" rx="1" fill="#64748B" />
          <rect x="24.6" y="9" width="2.4" height="17" rx="1" fill="#64748B" />
          <path d="M6.2 6L7.4 9H5L6.2 6Zm19.6 0L27 9h-2.4l1.2-3Z" fill="#0284C7" />
          <path d="M9.5 17a6.5 6.5 0 0 1 13 0v9h-13v-9Z" fill="#0EA5E9" />
          <path d="M16 7.5v3" stroke="#F59E0B" strokeWidth="1.6" strokeLinecap="round" />
          <rect x="8.5" y="17" width="15" height="9" rx="1" fill="#E2E8F0" stroke="#475569" strokeWidth="1.2" />
        </svg>
      );

    case 'space_19_athens': // Parthenon
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M4 12L16 5.5 28 12H4Z" fill="#E2E8F0" stroke="#475569" strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M7.5 12.5v11M11.8 12.5v11M16 12.5v11M20.2 12.5v11M24.5 12.5v11" stroke="#64748B" strokeWidth="2.1" strokeLinecap="round" />
          <rect x="4" y="23.5" width="24" height="3" rx="1" fill="#94A3B8" />
        </svg>
      );

    // ── Red Group ────────────────────────────────────────────────────────────
    case 'space_21_rome': // Colosseum
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M4.5 12.5c0-1.5 1.2-2.5 2.5-2.5h11c2.5 0 4.5 1.8 5.5 3.5h2.5c.8 0 1.5.7 1.5 1.5v11h-23V12.5Z" fill="#FDBA74" stroke="#C2410C" strokeWidth="1.4" />
          <path d="M8 26v-4a1.5 1.5 0 0 1 3 0v4M13.5 26v-4a1.5 1.5 0 0 1 3 0v4M19 26v-4a1.5 1.5 0 0 1 3 0v4" stroke="#9A3412" strokeWidth="1.5" />
          <path d="M8 17v-2.5a1.5 1.5 0 0 1 3 0V17M13.5 17v-2.5a1.5 1.5 0 0 1 3 0V17" stroke="#9A3412" strokeWidth="1.5" />
        </svg>
      );

    case 'space_23_madrid': // Puerta de Alcalá Arch
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M12 9.5L16 6l4 3.5H12Z" fill="#FB923C" />
          <rect x="4" y="10" width="24" height="16" rx="1.5" fill="#FED7AA" stroke="#C2410C" strokeWidth="1.3" />
          <path d="M7.5 26v-6.5a2 2 0 0 1 4 0V26M14 26v-8a2 2 0 0 1 4 0v8M20.5 26v-6.5a2 2 0 0 1 4 0V26" fill="#9A3412" />
        </svg>
      );

    case 'space_24_paris': // Eiffel Tower
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 3.5c-.6 7.5-2.8 15-8 23h4.2c1-2.5 2.2-3.8 3.8-3.8s2.8 1.3 3.8 3.8H24c-5.2-8-7.4-15.5-8-23Z" fill="#D97706" stroke="#78350F" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M12.3 17h7.4M13.7 12h4.6" stroke="#78350F" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    // ── Yellow Group ─────────────────────────────────────────────────────────
    case 'space_26_berlin': // Brandenburg Gate
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M13.5 7.5h5l-1-3h-3l-1 3Z" fill="#F59E0B" />
          <rect x="4" y="8" width="24" height="3.5" rx="0.8" fill="#E2E8F0" stroke="#475569" strokeWidth="1.2" />
          <path d="M6.5 11.5v13M11.2 11.5v13M16 11.5v13M20.8 11.5v13M25.5 11.5v13" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="3.5" y="24" width="25" height="3" rx="0.8" fill="#94A3B8" />
        </svg>
      );

    case 'space_27_moscow': // Saint Basil's Cathedral
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 4l2.5 5h-5L16 4Z" fill="#F59E0B" />
          <path d="M8.5 11.5c0-2 2.5-3.5 2.5-3.5s2.5 1.5 2.5 3.5a2.5 2.5 0 0 1-5 0Z" fill="#2563EB" />
          <path d="M18.5 11.5c0-2 2.5-3.5 2.5-3.5s2.5 1.5 2.5 3.5a2.5 2.5 0 0 1-5 0Z" fill="#16A34A" />
          <path d="M13 13c0-2.5 3-4.2 3-4.2s3 1.7 3 4.2a3 3 0 0 1-6 0Z" fill="#DC2626" />
          <rect x="6.5" y="15" width="19" height="11" rx="1.2" fill="#F8FAFC" stroke="#475569" strokeWidth="1.2" />
          <path d="M14 26v-5a2 2 0 0 1 4 0v5" fill="#DC2626" />
        </svg>
      );

    case 'space_29_london': // Big Ben
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 3l3.5 6.5h-7L16 3Z" fill="#475569" />
          <rect x="11" y="9.5" width="10" height="17" rx="1" fill="#FDE68A" stroke="#92400E" strokeWidth="1.3" />
          <circle cx="16" cy="14.5" r="3.2" fill="#FFFFFF" stroke="#92400E" strokeWidth="1.2" />
          <path d="M16 12.8v1.7l1.2.8" stroke="#1E293B" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      );

    // ── Green Group ──────────────────────────────────────────────────────────
    case 'space_31_toronto': // CN Tower
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 2.5v7.5" stroke="#E11D48" strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="16" cy="11.5" rx="5.5" ry="2.2" fill="#EC4899" stroke="#9D174D" strokeWidth="1.2" />
          <path d="M14.5 13.7h3l1.2 13.3h-5.4l1.2-13.3Z" fill="#94A3B8" stroke="#475569" strokeWidth="1.1" />
          <rect x="6" y="21" width="5" height="6" rx="0.8" fill="#64748B" />
          <rect x="21" y="19" width="5" height="8" rx="0.8" fill="#475569" />
        </svg>
      );

    case 'space_32_washington': // US Capitol Dome
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M16 4v3" stroke="#475569" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M11.5 14a4.5 4.5 0 0 1 9 0v3h-9v-3Z" fill="#F8FAFC" stroke="#475569" strokeWidth="1.2" />
          <rect x="4.5" y="17" width="23" height="9" rx="1" fill="#E2E8F0" stroke="#475569" strokeWidth="1.2" />
          <path d="M8 19v5M12 19v5M16 19v5M20 19v5M24 19v5" stroke="#64748B" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );

    case 'space_34_new_york': // Statue of Liberty
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M9.5 6.5l1.5 3M22.5 6.5l-1.5 3" stroke="#F59E0B" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="9.5" cy="5.5" r="2" fill="#FBBF24" />
          <path d="M12 10.5l4-3.5 4 3.5-1 3.5h-6l-1-3.5Z" fill="#10B981" />
          <path d="M12.5 14h7l1.5 13h-10l1.5-13Z" fill="#059669" />
          <path d="M9.5 8l3 7" stroke="#059669" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    // ── Dark Blue Group ──────────────────────────────────────────────────────
    case 'space_37_mexico': // Aztec Stepped Pyramid
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <circle cx="24" cy="8.5" r="3" fill="#F59E0B" />
          <rect x="12" y="9" width="8" height="3.5" rx="0.8" fill="#EA580C" />
          <rect x="9" y="13" width="14" height="4" rx="0.8" fill="#F97316" />
          <rect x="6" y="17.5" width="20" height="4" rx="0.8" fill="#EA580C" />
          <rect x="3.5" y="22" width="25" height="4.5" rx="0.8" fill="#C2410C" />
          <path d="M14 12.5h4l2 14h-8l2-14Z" fill="#FED7AA" />
        </svg>
      );

    case 'space_39_rio_de_janeiro': // Christ the Redeemer & Sugarloaf
      return (
        <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
          <path d="M4 25c2-6 5-9 8.5-9 2.5 0 4.5 2 6.5 5.5 2-2.5 4-4 6.5-4 2.5 0 3.5 2.5 3.5 7.5H4Z" fill="#16A34A" />
          <circle cx="16" cy="7.5" r="2" fill="#E2E8F0" stroke="#334155" strokeWidth="1.1" />
          <path d="M9.5 11.5h13M16 9.5v9" stroke="#334155" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M14 18.5h4v4h-4v-4Z" fill="#CBD5E1" stroke="#334155" strokeWidth="1.1" />
          <path d="M3 26.5c3-1 5-1 8 0s5 1 8 0 5-1 8 0" stroke="#0284C7" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    // ── Airports, Utilities, Chance, Chest, Taxes ────────────────────────────
    default:
      if (space.type === 'railroad') {
        return (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <path
              d="M27 7.5c.8.8.4 2.3-.7 3.4l-4.5 4.5 2.2 9.5-2.1 2.1-4.2-7.5-4.3 4.3.7 3.3-1.6 1.6-2.4-4-4-2.4 1.6-1.6 3.3.7 4.3-4.3-7.5-4.2 2.1-2.1 9.5 2.2 4.5-4.5c1.1-1.1 2.6-1.5 3.4-.7Z"
              fill="#334155"
              stroke="#0F172A"
              strokeWidth="1.1"
              strokeLinejoin="round"
            />
          </svg>
        );
      }

      if (space.type === 'utility') {
        return space.icon === 'water' ? (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <path d="M6 12h12a4 4 0 0 1 4 4v2h-4v-2H6v-4Z" fill="#0284C7" />
            <path d="M10 8h6M13 8v4" stroke="#0369A1" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M20 20.5c1.8 2.4 3 4 3 5.5a3 3 0 0 1-6 0c0-1.5 1.2-3.1 3-5.5Z" fill="#38BDF8" />
          </svg>
        ) : (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <circle cx="16" cy="16" r="10" fill="#F59E0B" fillOpacity="0.2" />
            <path d="M17.5 5L9.5 17h6l-1 10 8-12h-6l1-10Z" fill="#F59E0B" stroke="#B45309" strokeWidth="1.2" strokeLinejoin="round" />
          </svg>
        );
      }

      if (space.type === 'chance') {
        return (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <rect x="6" y="4" width="20" height="24" rx="4" fill="#F59E0B" fillOpacity="0.22" stroke="#D97706" strokeWidth="1.6" />
            <path
              d="M12.5 12c0-2 1.6-3.4 3.6-3.4 2.1 0 3.5 1.3 3.5 3.1 0 1.5-.8 2.4-2.1 3.1-1 .6-1.4 1.1-1.4 2.2v.6"
              stroke="#B45309"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="16.1" cy="22.5" r="1.6" fill="#B45309" />
          </svg>
        );
      }

      if (space.type === 'community_chest') {
        return (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <path d="M6 12a6 6 0 0 1 6-6h8a6 6 0 0 1 6 6v3H6v-3Z" fill="#0284C7" />
            <rect x="6" y="14.5" width="20" height="11" rx="2" fill="#0EA5E9" stroke="#0369A1" strokeWidth="1.3" />
            <rect x="13.5" y="13" width="5" height="4.5" rx="1" fill="#FACC15" stroke="#B45309" strokeWidth="1" />
            <circle cx="11" cy="8.5" r="1.4" fill="#FDE047" />
            <circle cx="21" cy="8.5" r="1.4" fill="#FDE047" />
          </svg>
        );
      }

      if (space.type === 'tax') {
        return space.icon === 'diamond' ? (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <path d="M6 11l10-5 10 5v11l-10 5-10-5V11Z" fill="#F59E0B" fillOpacity="0.22" stroke="#B45309" strokeWidth="1.5" strokeLinejoin="round" />
            <path d="M6 11l10 5 10-5M16 16v11M11 8.5l10 5" stroke="#B45309" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <svg width={s} height={s} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
            <rect x="7" y="5" width="18" height="22" rx="2.5" fill="#FFE4E6" stroke="#E11D48" strokeWidth="1.5" />
            <path d="M11 11h10M11 16h10M11 21h6" stroke="#BE123C" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="20.5" cy="21" r="2.2" fill="#E11D48" />
          </svg>
        );
      }

      return null;
  }
}
