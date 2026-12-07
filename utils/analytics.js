// The last `count` months as "YYYY-MM" keys, oldest first, e.g. ["2026-07", …, "2026-12"]
export function lastMonths(count = 6) {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1));
    return date.toISOString().slice(0, 7);
  });
}

// Pipeline stages that group documents by month of `dateField`, from the first month on.
// Each group gets `count` and the sum of `amountField` (if given).
export function monthlyStages(dateField, months, amountField) {
  return [
    { $match: { [dateField]: { $gte: new Date(`${months[0]}-01T00:00:00.000Z`) } } },
    {
      $group: {
        _id: { $dateToString: { format: "%Y-%m", date: `$${dateField}` } },
        count: { $sum: 1 },
        amount: { $sum: amountField ? `$${amountField}` : 0 },
      },
    },
  ];
}

// Puts grouped results onto the month list, with 0 for months that had nothing
export function fillMonths(months, groups) {
  return months.map((month) => {
    const group = groups.find((g) => g._id === month);
    const label = new Date(`${month}-01T00:00:00.000Z`).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
    return { month: label, count: group?.count ?? 0, amount: group?.amount ?? 0 };
  });
}
