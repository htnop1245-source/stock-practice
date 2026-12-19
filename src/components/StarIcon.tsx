/** 關注星號圖示：實心代表已關注 */
export default function StarIcon({ filled, className = "h-3.5 w-3.5" }: { filled: boolean; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 16 16" className={className} fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
      <path d="M8 1.8l1.85 3.85 4.2.55-3.07 2.92.78 4.17L8 11.27l-3.76 2.02.78-4.17L1.95 6.2l4.2-.55L8 1.8z" />
    </svg>
  );
}
