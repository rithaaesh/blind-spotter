# Video script draft

> Target length: 60–90 seconds. Replace `[TEAM_NAME]`, `[TEAM_MEMBER_NAMES]`, and `[PLACEHOLDER]` before recording.

## 0:00–0:08 — Opening

**Visual:** Title card: `Blind-turn warning prototype — simulation only`.

**Narration:** “We are `[TEAM_NAME]`. This is a software-only prototype for fail-safe warnings at a blind turn. It is not a road-ready detector.”

## 0:08–0:18 — Problem

**Visual:** Simple blind-bend illustration with a rider and hidden approaching vehicle.

**Narration:** “A rider can enter a bend without seeing an approaching road user. Existing blind-curve products use radar, lidar, cameras, or infrastructure warnings. Our project explores a fail-safe warning state model.”

## 0:18–0:31 — Implemented logic

**Visual:** Show the five state labels.

**Narration:** “The prototype has five states: CAUTION, VEHICLE COMING, OPPOSING DANGER, OVERDUE VEHICLE IN BEND, and FAULT. It counts entries and exits and detects overdue vehicles in the simulation.”

## 0:31–0:43 — Fail-safe behavior

**Visual:** Run the offline visual demo. Show camera failure and a healthy heartbeat that does not clear the fault.

**Narration:** “Unknown health does not count as healthy. A fault stays latched until an explicit recovery with confirmed camera and link health.”

## 0:43–0:54 — Evidence

**Visual:** Show test output and event CSV.

**Narration:** “The project includes automated safety-state tests and deterministic event logs. The current evidence is software behavior only.”

## 0:54–1:04 — Honest limitations

**Visual:** Side-by-side labels: `IMPLEMENTED` and `PLANNED`.

**Narration:** “Implemented: state logic, tests, simulation, and offline demo. Planned: real detection, roadside hardware, rider alerts, and communication. Detection accuracy and road safety are not measured.”

## 1:04–1:12 — Close

**Visual:** Team names and placeholder contact.

**Narration:** “This prototype shows one fail-safe software layer. Next, we would validate detection with labeled real footage and test hardware in a controlled environment. Team: `[TEAM_MEMBER_NAMES]`. Cost and deployment plan: `[PLACEHOLDER]`.”
