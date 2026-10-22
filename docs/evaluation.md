# Existing-tool evaluation — 22 October 2026

This is a source review, not a successful installation audit. External dependency downloads were blocked by DNS in the implementation environment. No upstream code or images were copied. Review references are pinned to the commits returned by GitHub.

| Candidate | Source evidence | Fit / limitations | Decision |
| --- | --- | --- | --- |
| Swellular (`thecheesypizza/swellular`, `16e07008693230503ae9942624ac774da88800a0`) | MIT LICENSE; README describes map, receiving sector, score, comparisons and diary. Package scripts run database migrations during build; authentication/server libraries are included. | Closest conceptual match. README score uses swell energy, wind/coast facing and optional model sea level. Mobile experience and implementation correctness were not run/audited. | Reference only. Do not inherit database/auth overhead or assume model sea level is an adequate tide score. |
| Surf Forecast MCP (`lucasinocencio1/mcp-surf-forecast`, `0e5f50674b4f7a84ef05f1f15ee36c13c73b7594`) | Python/FastAPI/Streamlit/MCP. `services/forecast.py` inspected: combines weather/marine by array index; missing values become zero in some quality checks; generic wave-size/period text. Root listing showed no LICENSE. | Useful API concept, but generic surf heuristics and timestamp alignment unsuitable for transparent spot/sport rankings. Redistribution licence not verified. | No code reused. Keep timestamp joins, null handling and sport rules in independent modules. |
| Surf Dash (`andrem8/surf_dash`, `40063db6ae68187be82c7a498f74d3d1366a6f2c`) | README describes Surfline API → S3 → Postgres, Airflow and Plotly. | Depends on Surfline and significant infrastructure. Earlier description of this repository as an independent forecast integration was incorrect. | Reject as foundation. |

## Screenshots and reproducibility

Screenshots could not be captured: Chromium launch was denied by the sandbox (macOS Mach-port permission), and local HTTP server binding was also denied. Browser tests are supplied for execution on an unrestricted machine/CI. No upstream or pilot screenshot claims are made. Upstream screenshots/reproducibility remain unverified; do not call this a completed hands-on comparison.

## Recommendation

Independent lean React/Vite app; six curated, explicitly provisional spots. Shared snapshots, timestamp-aligned adapters, auditable rules. A separate source/data licensing review is required before expanding providers or changing the non-commercial model.
