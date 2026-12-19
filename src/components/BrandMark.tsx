const LOGO_ON_DARK = '/assets/aistudio/bructa_logo_white_9aef0512.png';
const LOGO_ON_LIGHT = '/assets/aistudio/bructa_logo_crni_7f5ab486.png';

interface BrandMarkProps {
  subtitle?: string;
  tone?: 'onDark' | 'onLight';
  size?: 'sm' | 'md' | 'lg';
}

export function BrandMark({subtitle, tone = 'onDark', size = 'md'}: BrandMarkProps) {
  const isLightText = tone === 'onDark';
  const widthClass =
    size === 'sm' ? 'w-[128px]' : size === 'lg' ? 'w-[228px]' : 'w-[162px]';
  const subClass =
    size === 'sm'
      ? 'text-[8px] mt-1 tracking-[0.24em]'
      : size === 'lg'
        ? 'text-[10px] mt-2 tracking-[0.28em]'
        : 'text-[8.5px] mt-1.5 tracking-[0.26em]';

  return (
    <div className="inline-flex flex-col items-start shrink-0 select-none">
      {/* Transparent 1344x756 PNGs have outer margins; visible logo spans x:185..1158, y:229..525 */}
      <div className={`relative ${widthClass} aspect-[974/297] overflow-hidden`}>
        <img
          src={isLightText ? LOGO_ON_DARK : LOGO_ON_LIGHT}
          alt="BRUCTA Consulting & Automatisierung"
          draggable={false}
          className="absolute max-w-none w-[138%] h-[254.55%] -left-[19%] -top-[77.1%] pointer-events-none"
        />
      </div>
      {subtitle && (
        <span
          className={`${subClass} font-semibold uppercase leading-none ${
            isLightText ? 'text-[#8FA3BF]' : 'text-[#64748B]'
          }`}
        >
          {subtitle}
        </span>
      )}
    </div>
  );
}
