import Image from "next/image";

export function BrandLogo({ className = "size-11" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`relative inline-grid shrink-0 overflow-hidden rounded-xl border border-[#c4cbe4] bg-white p-0.5 shadow-sm ${className}`}
    >
      <Image
        alt=""
        className="rounded-[0.65rem] object-cover"
        fill
        sizes="48px"
        src="/mbc-logo.jpg"
      />
    </span>
  );
}
