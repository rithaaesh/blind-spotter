# 10-slide deck outline

> Editable outline. Replace `[PLACEHOLDER]` values before presenting.

## Slide 1 — Title

- **Title:** Fail-safe blind-turn warning prototype
- **Subtitle:** Offline simulation, not a road-ready system
- **Team:** `[PLACEHOLDER: team name and members]`
- **Visual:** Five state labels

## Slide 2 — Problem

- Blind bend limits rider sight distance.
- Existing blind-curve systems use radar, lidar, cameras, or infrastructure warnings.
- This project explores a fail-safe software layer.
- **Do not claim:** fewer crashes or measured detection performance.

## Slide 3 — Users and context

- Primary users: two-wheeler riders.
- Target location: `[PLACEHOLDER: town / district / road type]`
- Current evidence: no field interviews or real footage.
- **Visual:** rider and bend diagram.

## Slide 4 — Implemented prototype

- Five states: CAUTION, VEHICLE COMING, OPPOSING DANGER,
  OVERDUE VEHICLE IN BEND, FAULT.
- Entry/exit counting and overdue timing.
- Deterministic event CSV.
- **Visual:** state diagram.

## Slide 5 — Fail-safe behavior

- Missing or incomplete heartbeat remains FAULT.
- Unknown camera/link health is not healthy.
- Fault stays latched.
- Explicit recovery requires confirmed camera and link health.
- Out-of-order input latches fault.
- **Visual:** failure-priority flow.

## Slide 6 — Live demo

- Offline visual demo with scripted warning/failure scenarios.
- Show startup fault, warning sequence, latched failure, timeout, overdue.
- Event log and CSV download.
- **Visual:** screenshot or live demo.

## Slide 7 — Evidence and tests

- Automated safety-state tests.
- Deterministic simulation.
- Synthetic FFmpeg observation check.
- Real footage: none supplied.
- Accuracy, false alarms, latency, and reliability: **not measured**.
- **Visual:** test output and CSV snippets.

## Slide 8 — Planned real system

- Real camera/radar/lidar detection.
- Vehicle classification/tracking.
- Roadside-to-rider communication.
- Rider alert hardware and power.
- Controlled testing and real-footage calibration.
- **Visual:** implemented vs planned split.

## Slide 9 — Impact and future metrics

- Planned metrics: precision, recall, false positives, false negatives,
  warning latency, fault recovery time, availability.
- No numeric impact claimed.
- **Visual:** metric checklist.

## Slide 10 — Feasibility, cost, and ask

- Current feasibility: no package installation; Node.js tools only.
- Hardware / integration: `[PLACEHOLDER]`
- Cost: `[PLACEHOLDER: per-unit and pilot estimate]`
- Team: `[PLACEHOLDER]`
- Next step: controlled validation and labeled real footage.
