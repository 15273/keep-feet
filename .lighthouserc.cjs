/**
 * Lighthouse CI budgets for the AVIVFIT PWA (mobile).
 * Spec KPI: home screen load ≤2.5s on mobile → interactive / TTI-style budget.
 */
module.exports = {
  ci: {
    collect: {
      staticDistDir: "apps/web/dist",
      url: ["/"],
      numberOfRuns: 1,
      settings: {
        // Mobile KPI: home interactive ≤2.5s
        formFactor: "mobile",
        throttling: {
          rttMs: 150,
          throughputKbps: 1638.4,
          cpuSlowdownMultiplier: 4,
        },
        screenEmulation: {
          mobile: true,
          width: 412,
          height: 915,
          deviceScaleFactor: 2.625,
          disabled: false,
        },
        onlyCategories: ["performance"],
      },
    },
    assert: {
      assertions: {
        "categories:performance": ["warn", { minScore: 0.5 }],
        "first-contentful-paint": ["warn", { maxNumericValue: 2500 }],
        "largest-contentful-paint": ["error", { maxNumericValue: 4000 }],
        interactive: ["warn", { maxNumericValue: 2500 }],
        "speed-index": ["warn", { maxNumericValue: 4000 }],
      },
    },
    upload: {
      target: "temporary-public-storage",
    },
  },
};
