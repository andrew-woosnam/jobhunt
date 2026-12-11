# UX verification captures

The left side of each comparison is the approved prototype. The right side is the Worker rendering synthetic data from local D1. Each pair was captured at the same viewport before being combined for review.

| View | Viewport | Comparison | Implementation at full size |
| --- | --- | --- | --- |
| Queue and ready detail | 1440 × 900 | [Side by side](comparison-desktop.png) | [Desktop](implementation-desktop.png) |
| Queue and ready detail | 1280 × 800 | [Side by side](comparison-laptop.png) | [Laptop](implementation-laptop.png) |
| Queue | 390 × 844 | [Side by side](comparison-mobile.png) | [Mobile queue](implementation-mobile.png) |
| Incomplete application | 390 × 844 | [Side by side](comparison-mobile-detail.png) | [Mobile detail](implementation-mobile-detail.png) |
| Combined filters | 1440 × 900 | [Side by side](comparison-filters.png) | [Filters](implementation-filters.png) |
| Application history | 1440 × 900 | [Side by side](comparison-history.png) | [History](implementation-history.png) |
| Screening profile | 1440 × 900 | [Side by side](comparison-settings.png) | [Settings](implementation-settings.png) |

The paired screenshots show the same shell, pane proportions, compact rows, accents, salary traces, selection treatment and question editor. The synthetic queue order differs in ties because the Worker uses D1 insertion IDs and the prototype uses fixture ages. History uses recorded dates and includes Accepted and Withdrawn. The profile panel uses the fields supported by the real company records. The implementation plan explains those differences and the remaining automation work. [Plan](../PLAN.md)
