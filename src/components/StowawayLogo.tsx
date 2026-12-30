interface StowawayLogoProps {
  size?: number;
  className?: string;
}

export default function StowawayLogo({ size = 28, className = '' }: StowawayLogoProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-[var(--border-subtle)] ${className}`}
      style={{ width: size, height: size, backgroundColor: '#ffffff' }}
    >
      <img
        src="/stowaway-logo.webp"
        alt="Stowaway logo"
        width={size}
        height={size}
        className="h-full w-full scale-[1.42] object-cover object-center"
      />
    </span>
  );
}
