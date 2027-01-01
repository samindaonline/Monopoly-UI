export const MONIVO_LOGO_SRC = `${import.meta.env.BASE_URL}images/monivo-logo.jpg`;
export const MONIVO_OWL_SRC = `${import.meta.env.BASE_URL}images/monivo-owl-logo.png`;
export const MONIVO_BRAND_GREEN = '#009E60';

interface BrandMarkProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const MARK_SIZE_CLASSES: Record<NonNullable<BrandMarkProps['size']>, string> = {
  xs: 'w-6 h-6 rounded-md',
  sm: 'w-7 h-7 rounded-lg',
  md: 'w-8 h-8 rounded-xl',
  lg: 'w-12 h-12 rounded-2xl',
  xl: 'w-14 h-14 rounded-2xl',
};

export function MonivoLogoMark({ size = 'md', className = '' }: BrandMarkProps) {
  return (
    <span
      className={`${MARK_SIZE_CLASSES[size]} overflow-hidden bg-black inline-flex items-center justify-center shrink-0 ring-1 ring-black/10 dark:ring-white/10 ${className}`}
    >
      <img
        src={MONIVO_LOGO_SRC}
        alt="Monivo by Lazarus"
        className="w-full h-full object-contain"
        decoding="async"
      />
    </span>
  );
}

interface BrandWordmarkProps {
  size?: 'sm' | 'md' | 'lg';
  layout?: 'inline' | 'stacked';
  tone?: 'auto' | 'light';
  className?: string;
}

export function MonivoWordmark({
  size = 'md',
  layout = 'inline',
  tone = 'auto',
  className = '',
}: BrandWordmarkProps) {
  const titleClass =
    tone === 'light'
      ? 'text-white'
      : 'text-slate-900 dark:text-slate-100';

  if (layout === 'stacked') {
    const stackedTitleSize =
      size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-xl' : 'text-base';
    const stackedSuffixSize =
      size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-xs' : 'text-[11px]';

    return (
      <span className={`inline-flex flex-col leading-none ${className}`}>
        <span
          className={`font-display font-bold tracking-tight ${stackedTitleSize} ${titleClass}`}
        >
          Monivo
        </span>
        <span
          className={`font-display font-semibold tracking-tight ${stackedSuffixSize} text-[#009E60] mt-0.5`}
        >
          by Lazarus
        </span>
      </span>
    );
  }

  const inlineTitleSize =
    size === 'sm'
      ? 'text-sm lg:text-base'
      : size === 'lg'
        ? 'text-lg sm:text-xl'
        : 'text-base sm:text-lg';
  const inlineSuffixSize =
    size === 'sm'
      ? 'text-[11px] lg:text-xs'
      : size === 'lg'
        ? 'text-xs sm:text-sm'
        : 'text-[11px] sm:text-xs';

  return (
    <span
      className={`inline-flex items-baseline gap-1 whitespace-nowrap leading-none ${className}`}
    >
      <span
        className={`font-display font-bold tracking-tight ${inlineTitleSize} ${titleClass}`}
      >
        Monivo
      </span>
      <span
        className={`font-display font-semibold tracking-tight ${inlineSuffixSize} text-[#009E60]`}
      >
        by Lazarus
      </span>
    </span>
  );
}
