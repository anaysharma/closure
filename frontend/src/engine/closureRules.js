// Core Closure360 classification, normalization, and aggregation rules.
// Shared across the Service Worker, Web Worker fallback, and unit checks.

export const CATEGORY_KEYS = ["B2C COD", "B2C PREPAID", "B2B", "HEAVY"];

export function normalize(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
}

export function normalizeAwb(value) {
  return String(value ?? "")
    .trim()
    .replace(/^['`]+/, "")
    .replace(/\s+/g, "");
}

export function cleanMainAwb(value) {
  return String(value ?? "")
    .trim()
    .replace(/^`+/, "");
}

export function findColumn(headers, names) {
  const normalizedNames = names.map(normalize);
  return headers.findIndex((header) =>
    normalizedNames.includes(normalize(header))
  );
}

export function classifyShipment(productType, paymentType) {
  const product = normalize(productType);
  const payment = normalize(paymentType);

  if (product === "heavy") return "HEAVY";
  if (product === "b2b") return "B2B";

  if (product === "b2c" && payment === "cod") {
    return "B2C COD";
  }

  if (product === "b2c" && (payment === "pre paid" || payment === "prepaid")) {
    return "B2C PREPAID";
  }

  return "UNCLASSIFIED";
}

export function dispatchFlag(value) {
  const v = normalize(value);
  return v === "1" || v === "yes" || v === "true" || v === "y";
}

export function classifyStatus(status) {
  const value = normalize(status);

  if (value.includes("delivered")) return "delivered";
  if (value.includes("pending") || value.includes("in transit")) return "pending";
  if (value.includes("dispatched") || value.includes("dispatch")) return "dispatchMode";
  return "other";
}

export function getSnapshotStatusBucket(status) {
  const value = String(status ?? "").trim().toLowerCase();

  if (value.includes("deliver")) {
    return "delivered";
  }

  if (
    value.includes("undeliver") ||
    value.includes("pending") ||
    value.includes("in transit") ||
    value.includes("reattempt")
  ) {
    return "pending";
  }

  if (
    value.includes("dispatch") ||
    value.includes("out for delivery") ||
    value.includes("ofd")
  ) {
    return "dispatchMode";
  }

  return "other";
}

export function emptyStats() {
  return {
    totalAWBs: 0,
    todayDispatch: 0,
    delivered: 0,
    pending: 0,
    dispatchMode: 0,
    other: 0,
    closureRate: 0,
    categories: {
      "B2C COD": 0,
      "B2C PREPAID": 0,
      HEAVY: 0,
      B2B: 0,
      UNCLASSIFIED: 0
    }
  };
}

export function emptyCategoryStats() {
  return {
    total: 0,
    todayDispatch: 0,
    delivered: 0,
    pending: 0,
    dispatchMode: 0,
    other: 0,
    closureRate: 0
  };
}

export function emptyReportMetric() {
  return {
    dispatched: 0,
    delivered: 0,
    notAttempt: 0,
    pending: 0,
    other: 0
  };
}

export function finalizeStats(stats) {
  stats.closureRate = stats.todayDispatch
    ? Number(((stats.delivered / stats.todayDispatch) * 100).toFixed(2))
    : 0;
  return stats;
}

export function createGroup() {
  return {
    metrics: emptyStats(),
    categories: {}
  };
}

export function updateGroup(group, category, statusBucket, isTodayDispatch) {
  const metrics = group.metrics;

  if (category !== "UNCLASSIFIED") {
    metrics.totalAWBs++;
    metrics.categories[category]++;

    if (!group.categories[category]) {
      group.categories[category] = emptyCategoryStats();
    }
    group.categories[category].total++;
  } else {
    metrics.categories.UNCLASSIFIED++;
  }

  if (!isTodayDispatch) return;

  metrics.todayDispatch++;
  metrics[statusBucket]++;

  if (category !== "UNCLASSIFIED") {
    const categoryStats = group.categories[category];
    categoryStats.todayDispatch++;
    categoryStats[statusBucket]++;
  }
}

export function finalizeGroup(group) {
  finalizeStats(group.metrics);
  Object.values(group.categories).forEach(finalizeStats);
  return group;
}

export function addReportMetric(target, statusBucket) {
  target.dispatched += 1;
  if (statusBucket === "delivered") {
    target.delivered += 1;
  } else if (statusBucket === "dispatchMode") {
    target.notAttempt += 1;
  } else if (statusBucket === "pending") {
    target.pending += 1;
  } else {
    target.other += 1;
  }
}
