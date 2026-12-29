const PEOPLE = Array.from({ length: 100 }, (_, index) => index);

interface HundredPeopleProps {
  readonly count: number;
  readonly label: string;
}

/** A hundred people are easier to imagine than a percentage. */
export function HundredPeople({ count, label }: HundredPeopleProps) {
  return (
    <svg aria-label={label} className="hundred-people" role="img" viewBox="0 0 200 110">
      {PEOPLE.map((index) => (
        <g
          data-active={index < count ? "" : undefined}
          key={index}
          transform={`translate(${(index % 20) * 10 + 5} ${Math.floor(index / 20) * 22 + 2})`}
        >
          <circle cy="3" r="2.6" />
          <path d="M-3.6 18V10.4a3.6 3.6 0 0 1 7.2 0V18z" />
        </g>
      ))}
    </svg>
  );
}
