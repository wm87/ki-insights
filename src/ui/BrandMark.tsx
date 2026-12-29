/** A warm point, the human, in the middle of a growing circle. */
export function BrandMark() {
  return (
    <svg aria-hidden className="brand-mark" viewBox="0 0 36 36">
      <circle className="brand-circle" cx="18" cy="18" r="10.5" />
      <circle className="brand-star" cx="25.4" cy="10.6" r="2.6" />
      <circle className="brand-point" cx="18" cy="18" r="3.4" />
    </svg>
  );
}
