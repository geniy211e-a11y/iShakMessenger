interface LogoMarkProps {
  size?: 'sm' | 'lg';
  imgClassName?: string;
}

export function LogoMark({ size = 'sm', imgClassName }: LogoMarkProps) {
  const isLarge = size === 'lg';
  const sizeClasses =
    imgClassName ?? `w-auto ${isLarge ? 'h-[42px] sm:h-[46px]' : 'h-[26px] sm:h-[30px]'}`;

  return (
    <div className="inline-flex items-center select-none shrink-0" aria-label="iShak Messenger">
      <img
        src="/assets/aistudio/image_013f9053.png"
        alt="iShak Messenger"
        draggable={false}
        className={`object-contain mix-blend-multiply dark:invert dark:mix-blend-screen ${sizeClasses}`}
      />
    </div>
  );
}
