// Off-peak sessions (podHq 0130, Croydon first): a cheaper credit that
// only books slots starting in the room's off-peak hours, UK time.
// create_booking() enforces it; this only decides what staff are shown.
// Same rules as podhq-client's src/lib/pods/off-peak.ts.

export function isOffPeakSlot(slotStart: Date, offPeakHours: number[]): boolean {
  if (offPeakHours.length === 0) return false;
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "numeric", hourCycle: "h23" }).format(slotStart)
  );
  return offPeakHours.includes(hour);
}

function clock(hour: number): string {
  if (hour % 24 === 0) return "midnight";
  if (hour === 12) return "midday";
  return hour < 12 ? `${hour}am` : `${hour - 12}pm`;
}

/** "10am to 4pm and 9pm to 6am", joining hours that run past midnight. */
export function offPeakTimesLabel(offPeakHours: number[]): string {
  const hours = new Set(offPeakHours);
  if (hours.size === 0) return "";
  if (hours.size === 24) return "all day";
  const spans: string[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const startsHere = hours.has(hour) && !hours.has((hour + 23) % 24);
    if (!startsHere) continue;
    let end = hour;
    while (hours.has(end % 24)) end++;
    spans.push(`${clock(hour)} to ${clock(end % 24)}`);
  }
  return spans.join(" and ");
}
