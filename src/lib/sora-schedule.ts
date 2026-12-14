// Monday through Friday. Each locale supplies its own day labels.
const weekdays: { t: string; taken?: boolean }[][] = [
  [{ t: "8:00" }, { t: "9:30", taken: true }, { t: "11:00" }, { t: "14:00", taken: true }, { t: "16:30" }, { t: "18:00" }],
  [{ t: "8:00", taken: true }, { t: "10:00" }, { t: "12:30" }, { t: "15:00" }, { t: "17:00", taken: true }, { t: "19:00" }],
  [{ t: "9:00" }, { t: "10:30" }, { t: "13:00", taken: true }, { t: "15:30" }, { t: "17:30" }],
  [{ t: "8:30" }, { t: "10:00", taken: true }, { t: "11:30" }, { t: "14:30" }, { t: "16:00", taken: true }, { t: "18:30" }],
  [{ t: "8:00" }, { t: "9:30" }, { t: "11:00", taken: true }, { t: "13:30" }],
];

export function soraSchedule(days: string[]) {
  if (days.length !== weekdays.length) throw new Error("Expected five clinic days");
  return Object.fromEntries(days.map((day, index) => [day, weekdays[index]]));
}
