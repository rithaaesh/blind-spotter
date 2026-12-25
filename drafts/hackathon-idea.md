# Hackathon idea submission draft

> Editable draft. Replace bracketed placeholders before submission. This document describes the implemented simulation and planned real system separately.

## 1. Theme

**Theme:** `[PLACEHOLDER: official hackathon theme]`

The prototype addresses fail-safe warning logic for a rider approaching a blind turn. The current project is a software simulation, not a validated road system.

## 2. Problem

At a blind bend, a rider may not see an approaching two-wheeler or other road user until late. The proposed concept uses roadside observations and rider alerts to warn earlier.

The current prototype does not detect vehicles or prove that earlier warning reduces crashes. Those outcomes are **not measured**.

## 3. Users and place

**Primary users:** two-wheeler riders using roads with limited sight distance.

**Target place:** `[PLACEHOLDER: town, district, road class, and trial location]`

**Team / organization:** `[PLACEHOLDER: team name and members]`

The project has not yet selected a real deployment location or conducted field interviews.

## 4. Proposed solution

### Implemented in this prototype

- A deterministic five-state warning state machine:
  `CAUTION`, `VEHICLE COMING`, `OPPOSING DANGER`,
  `OVERDUE VEHICLE IN BEND`, and `FAULT`.
- Entry/exit counting and overdue timing.
- Fail-latched camera, communication, heartbeat, startup, and out-of-order handling.
- Offline scripted visual demo and event CSV logs.
- Automated safety-state tests.
- Optional FFmpeg motion-observation utility for calibration only.

### Planned, not implemented

- Real roadside camera or radar/lidar detection.
- Vehicle classification and tracking.
- Reliable roadside-to-rider communication.
- Rider alert hardware and field failover.
- Real-world calibration and deployment.

## 5. Novelty

The proposed novelty is a fail-safe state model that keeps faults latched and refuses to interpret unknown health as healthy. The prototype also separates warning states from `FAULT`, with no all-clear state.

Existing blind-curve systems already use roadside radar, lidar, cameras, and infrastructure-to-vehicle warnings. This project does not claim to be the first such system or to outperform prior art.

## 6. Impact and metrics

**Claimed now:** the software demonstrates state transitions and logs events.

**Not measured:** detection precision/recall, false alarms, missed warnings, warning latency, rider response, crash reduction, power use, range, reliability, and cost.

**Proposed future metrics:**

- Detection precision and recall on labeled real footage.
- False-positive and false-negative rates.
- End-to-end warning latency.
- Fault detection and recovery time.
- Field availability and rider comprehension.

No numeric impact is claimed in this prototype.

## 7. Evidence

Evidence currently available:

- Automated Node.js tests for state transitions and failure handling.
- Deterministic simulation event CSV.
- Offline visual demo event CSV.
- Synthetic FFmpeg motion observation check.

No real roadside footage or hardware evidence is included. Accuracy and real-world performance remain **not measured**.

## 8. Feasibility and cost

**Current feasibility:** the logic, tests, simulation, and offline demo run with installed Node.js tools and no package installation.

**Planned hardware and integration:** `[PLACEHOLDER: camera/radar/lidar, compute, communication, power, enclosure, rider alert]`

**Estimated cost:** `[PLACEHOLDER: team to estimate per unit and pilot cost]`

**Known blockers:** real detection, reliable communications, field power, calibration, approvals, environmental testing, and cybersecurity are unresolved.
